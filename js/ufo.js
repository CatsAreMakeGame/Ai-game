(() => {
  'use strict';
  const AG = window.AG;
  const { Game, HEIGHT, WIDTH, clamp } = AG;
  const epsilon = 1e-8;
  const flightStates = ['playing', 'intermission'];

  function createUfoState() {
    return { laserEnabled: false, peakTier: false, hullMultiplier: 1, shield: 0, shieldStored: null, shieldRearm: 0, shieldSinceFill: 0, targetMode: false,
      fireIn: 0, beamVisible: false };
  }

  function tierForEnergy(energy, peakTier = false) {
    if (energy + epsilon >= 300 || (peakTier && energy + epsilon >= 285)) return 1.6;
    return energy >= 200 ? 1.4 : energy >= 100 ? 1.2 : 1;
  }

  Object.assign(Game.prototype, {
    ufoStatMultiplier() {
      const run = this.run;
      if (!run?.ufo) return 1;
      if (run.energy + epsilon >= 300) run.ufo.peakTier = true;
      else if (run.energy + epsilon < 285) run.ufo.peakTier = false;
      return tierForEnergy(run.energy, run.ufo.peakTier);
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
      if (!this.canUseUfo() || this.run.ufo.shield > 0) return false;
      const { ufo, energy } = this.run;
      if (!ufo.laserEnabled && energy + epsilon < 100) return false;
      ufo.laserEnabled = !ufo.laserEnabled;
      ufo.beamVisible = false;
      return true;
    },

    ufoShieldRefillSeconds() {
      return this.ufoStatMultiplier() >= 1.6 ? 20 : 30;
    },

    lowerUfoShield() {
      const { ufo } = this.run;
      ufo.shieldStored = ufo.shield;
      ufo.shield = 0;
      ufo.shieldRearm = 1;
    },

    toggleUfoShield() {
      if (!this.canUseUfo()) return false;
      const { ufo, player, ship } = this.run;
      if (ufo.shield > 0) {
        this.lowerUfoShield();
        return true;
      }
      if (ufo.shieldRearm > epsilon) return false;
      this.syncUfoHull();
      const canRefill = ufo.shieldStored == null || ufo.shieldSinceFill + epsilon >= this.ufoShieldRefillSeconds();
      if (canRefill) {
        ufo.shieldStored = player.hp * ship.ufo.shieldHull;
        ufo.shieldSinceFill = 0;
      }
      if (!(ufo.shieldStored > 0)) return false;
      ufo.shield = ufo.shieldStored;
      player.regenDelay = 0;
      ufo.targetMode = false;
      ufo.beamVisible = false;
      return true;
    },

    toggleUfoTractor() {
      if (!this.canUseUfo()) return false;
      const { ufo, ship, energy } = this.run;
      if (ufo.shield > 0) return false;
      if (!ufo.targetMode && (this.state !== 'playing' || energy + epsilon < ship.ufo.tractor.cost)) return false;
      ufo.targetMode = !ufo.targetMode;
      return true;
    },

    selectUfoTractor(point) {
      if (!this.canUseUfo() || this.state !== 'playing' || !this.run.ufo.targetMode || this.run.ufo.shield > 0 || !point) return false;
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

    fireUfoPlasma(adminRepeat = false) {
      if (!this.canUseUfo()) return false;
      const run = this.run;
      const { ufo, ship, player } = run;
      const spec = ship.ufo.plasma;
      const freeCast = adminRepeat && this.testing;
      if (ufo.shield > 0 || (!freeCast && run.energy + epsilon < spec.cost)) return false;
      const multiplier = this.ufoStatMultiplier();
      if (!freeCast) run.energy = Math.max(0, run.energy - spec.cost);
      this.syncUfoHull();
      run.shots.push({ x: player.x, y: player.y - 18, vx: 0, vy: -950, size: 25,
        ufoShot: 'pulse', damage: spec.damage * multiplier * 2 ** this.boostCount('doubleDamage') * this.snowflakeMultiplier() });
      this.notify('fire');
      return true;
    },

    updateUfo(dt) {
      const run = this.run;
      if (!run.ufo) return;
      run.ufo.shieldRearm = Math.max(0, (run.ufo.shieldRearm ?? 0) - dt);
      run.ufo.shieldSinceFill = Math.min(30, (run.ufo.shieldSinceFill ?? 0) + dt);
      run.ufo.beamVisible = false;
      if (run.energy + epsilon < 100) run.ufo.laserEnabled = false;
      this.syncUfoHull();
    },

    hitUfoBeam(halfWidth, damage) {
      const run = this.run;
      const { player } = run;
      for (let index = run.enemies.length - 1; index >= 0; index--) {
        const enemy = run.enemies[index];
        if (enemy.allied || enemy.y >= player.y || enemy.y < -enemy.size ||
            Math.abs(enemy.x - player.x) > halfWidth + enemy.size) continue;
        this.hitEnemy(index, damage, 'ufoBeam', enemy.x);
      }
      for (const rock of run.asteroids) {
        if (rock.y < player.y && Math.abs(rock.x - player.x) <= halfWidth + rock.size) this.hitAsteroid(rock, damage);
      }
    },

    fireUfoPrimary(dt) {
      const run = this.run;
      const { ufo, ship, player } = run;
      if (ufo.shield > 0) return;
      const laser = ufo.laserEnabled && run.energy + epsilon >= 100;
      const spec = laser ? ship.ufo.beam : ship.ufo.shooter;
      const multiplier = this.ufoStatMultiplier();
      ufo.beamVisible = laser;
      ufo.fireIn -= dt;
      if (ufo.fireIn > epsilon) return;
      const interval = spec.interval * this.fireIntervalMultiplier() / ((laser ? 1 : multiplier) * this.snowflakeMultiplier());
      ufo.fireIn = Math.max(0, ufo.fireIn + interval);
      if (!laser) {
        const count = this.primaryProjectileCount(this.upgradeEffects().barrels);
        const damage = this.shotDamage();
        const pierceLimit = multiplier >= 1.6 ? 3 : multiplier >= 1.4 ? 2 : 1;
        for (let index = 0; index < count; index++) {
          const x = player.x + (index - (count - 1) / 2) * 16;
          run.shots.push({ x, y: player.y - 18, vx: 0, vy: -850, size: 8, ufoShot: 'bolt', damage, pierceLimit });
        }
        this.notify('fire');
      } else {
        this.hitUfoBeam(14, this.shotDamage() * .5);
      }
    }
  });

  Object.assign(AG, { createUfoState, tierForEnergy });
})();
