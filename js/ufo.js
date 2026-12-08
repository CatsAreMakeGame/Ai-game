(() => {
  'use strict';
  const AG = window.AG;
  const { Game, HEIGHT, WIDTH, clamp } = AG;
  const epsilon = 1e-8;
  const flightStates = ['playing', 'intermission'];

  function createUfoState() {
    return { mode: 'beam', hullMultiplier: 1, shield: 0, targetMode: false,
      fireIn: 0, beamVisible: false, plasma: null };
  }

  function tierForEnergy(energy) {
    return 1 + Math.min(3, Math.max(0, Math.floor((energy + epsilon) / 100))) * .2;
  }

  Object.assign(Game.prototype, {
    ufoStatMultiplier() {
      return this.run?.ufo ? tierForEnergy(this.run.energy) : 1;
    },

    syncUfoHull() {
      const { ufo, player } = this.run;
      if (!ufo) return;
      const multiplier = this.ufoStatMultiplier();
      if (ufo.hullMultiplier === multiplier) return;
      player.hp *= multiplier / ufo.hullMultiplier;
      ufo.hullMultiplier = multiplier;
    },

    canUseUfo() {
      return Boolean(this.run?.ufo && this.run.player.hp > 0 && flightStates.includes(this.state));
    },

    toggleUfoMode() {
      if (!this.canUseUfo()) return false;
      const { ufo } = this.run;
      ufo.mode = ufo.mode === 'beam' ? 'shooter' : 'beam';
      ufo.beamVisible = false;
      return true;
    },

    toggleUfoShield() {
      if (!this.canUseUfo()) return false;
      const { ufo, player, ship } = this.run;
      if (!ufo.shield && this.run.energy <= epsilon) return false;
      ufo.shield = ufo.shield > 0 ? 0 : player.hp * ship.ufo.shieldHull;
      return true;
    },

    toggleUfoTractor() {
      if (!this.canUseUfo()) return false;
      const { ufo, ship, energy } = this.run;
      if (!ufo.targetMode && (this.state !== 'playing' || energy + epsilon < ship.ufo.tractor.cost)) return false;
      ufo.targetMode = !ufo.targetMode;
      return true;
    },

    selectUfoTractor(point) {
      if (!this.canUseUfo() || this.state !== 'playing' || !this.run.ufo.targetMode || !point) return false;
      const run = this.run;
      const spec = run.ship.ufo.tractor;
      if (run.energy + epsilon < spec.cost) return false;
      let target = null;
      let nearest = Infinity;
      for (const enemy of run.enemies) {
        if (enemy.allied || enemy.hp <= 0 || enemy.y < -enemy.size) continue;
        const distance = Math.hypot(point.x - enemy.x, point.y - enemy.y);
        if (distance <= enemy.size + 12 && distance < nearest) { target = enemy; nearest = distance; }
      }
      if (!target) return false;
      run.ufo.targetMode = false;
      run.energy = Math.max(0, run.energy - spec.cost);
      this.syncUfoHull();
      target.ufoStun = spec.seconds;
      target.ufoPull = .35;
      target.energyBlastCharge = null;
      target.tendrilCharge = null;
      return true;
    },

    updateUfoStun(enemy, dt) {
      if (!(enemy.ufoStun > 0)) return false;
      const { player } = this.run;
      if (enemy.ufoPull > 0) {
        const step = Math.min(1, dt / enemy.ufoPull);
        const x = clamp(player.x, enemy.size, WIDTH - enemy.size);
        const y = Math.max(enemy.size, player.y - 76);
        enemy.x += (x - enemy.x) * step;
        enemy.y += (y - enemy.y) * step;
        enemy.ufoPull = Math.max(0, enemy.ufoPull - dt);
      }
      enemy.ufoStun = Math.max(0, enemy.ufoStun - dt);
      return true;
    },

    fireUfoPlasma() {
      if (!this.canUseUfo()) return false;
      const run = this.run;
      const { ufo, ship, player } = run;
      const spec = ship.ufo.plasma;
      if (ufo.plasma) return false;
      if (ufo.mode === 'shooter') {
        if (run.energy + epsilon < spec.pulseCost) return false;
        const multiplier = this.ufoStatMultiplier();
        run.energy = Math.max(0, run.energy - spec.pulseCost);
        this.syncUfoHull();
        run.shots.push({ x: player.x, y: player.y - 18, vx: 0, vy: -950, size: 25,
          ufoShot: 'pulse', launchY: player.y, damage: spec.pulseDamage * multiplier,
          closeDamage: spec.pulseCloseDamage * multiplier });
        this.notify('fire');
      } else {
        if (run.energy + epsilon < spec.energyPerSecond * spec.tick) return false;
        ufo.plasma = { seconds: spec.seconds, tick: 0 };
      }
      return true;
    },

    updateUfo(dt) {
      const run = this.run;
      const { ufo, ship } = run;
      if (!ufo) return;
      ufo.beamVisible = false;
      if (ufo.shield > 0) {
        run.energy = Math.max(0, run.energy - ship.ufo.shieldDrain * dt);
        if (run.energy <= epsilon) ufo.shield = 0;
      }
      const channel = ufo.plasma;
      if (channel) {
        const spec = ship.ufo.plasma;
        const elapsed = Math.min(channel.seconds, dt, run.energy / spec.energyPerSecond);
        run.energy = Math.max(0, run.energy - elapsed * spec.energyPerSecond);
        channel.seconds -= elapsed;
        channel.tick += elapsed;
        this.syncUfoHull();
        while (channel.tick + epsilon >= spec.tick) {
          channel.tick = Math.max(0, channel.tick - spec.tick);
          const factor = this.ufoStatMultiplier();
          this.hitUfoBeam(25, spec.beamDps * spec.tick * factor, spec.beamCloseDps * spec.tick * factor);
        }
        if (channel.seconds <= epsilon || run.energy <= epsilon) ufo.plasma = null;
      }
      this.syncUfoHull();
    },

    hitUfoBeam(halfWidth, damage, closeDamage = damage) {
      const run = this.run;
      const { player } = run;
      const close = run.ship.ufo.plasma.closeRange;
      for (let index = run.enemies.length - 1; index >= 0; index--) {
        const enemy = run.enemies[index];
        if (enemy.allied || enemy.y >= player.y || enemy.y < -enemy.size ||
            Math.abs(enemy.x - player.x) > halfWidth + enemy.size) continue;
        this.hitEnemy(index, Math.hypot(enemy.x - player.x, enemy.y - player.y) <= close ? closeDamage : damage, 'ufoBeam', enemy.x);
      }
      for (const rock of run.asteroids) {
        if (rock.y < player.y && Math.abs(rock.x - player.x) <= halfWidth + rock.size) this.hitAsteroid(rock, damage);
      }
    },

    fireUfoPrimary(dt) {
      const run = this.run;
      const { ufo, ship, player } = run;
      const shooter = ufo.mode === 'shooter';
      const spec = shooter ? ship.ufo.shooter : ship.ufo.beam;
      const multiplier = this.ufoStatMultiplier();
      ufo.beamVisible = !shooter;
      ufo.fireIn -= dt;
      if (ufo.fireIn > epsilon) return;
      ufo.fireIn = Math.max(0, ufo.fireIn + spec.interval / multiplier);
      const damage = spec.damage * multiplier;
      if (shooter) {
        const count = this.primaryProjectileCount(this.upgradeEffects().barrels);
        const damage = this.shotDamage();
        for (let index = 0; index < count; index++) {
          const x = player.x + (index - (count - 1) / 2) * 16;
          run.shots.push({ x, y: player.y - 18, vx: 0, vy: -850, size: 8, ufoShot: 'bolt', damage });
        }
        this.notify('fire');
      } else this.hitUfoBeam(14, damage);
    }
  });

  Object.assign(AG, { createUfoState, tierForEnergy });
})();
