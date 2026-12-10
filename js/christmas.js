(() => {
  'use strict';
  const AG = window.AG;
  const milestones = {
    5: { credit: 250 },
    10: { credit: 400, gem: 1, boostBundle: 1, jollyGiftBag: 1 },
    15: { snowCrystal: 1 },
    20: { credit: 600, gem: 2, upgradeBundle: 1, jollyGiftBag: 1 },
    25: { credit: 1200, gem: 3, boostBundle: 3, upgradeBundle: 2, jollyGiftBag: 2, hotChocolate: 1 },
    30: { credit: 800, gem: 2, boostBundle: 2, jollyGiftBag: 1 },
    35: { upgradeCrate: 1 },
    40: { credit: 1000, gem: 2, upgradeBundle: 2, jollyGiftBag: 1 },
    45: { snowCrystal: 2 },
    50: { credit: 3000, gem: 8, upgradeCrate: 3, shipCrate: 2, jollyGiftBag: 5, hotChocolate: 1 },
    55: { boostBundle: 3 },
    60: { credit: 1200, gem: 3, upgradeBundle: 2, jollyGiftBag: 1 },
    65: { shipCrate: 1 },
    70: { credit: 1400, gem: 3, boostBundle: 3, jollyGiftBag: 1 },
    75: { credit: 3500, gem: 9, enemyCrate: 3, upgradeBundle: 5, jollyGiftBag: 2, hotChocolate: 1 },
    80: { credit: 1600, gem: 4, upgradeCrate: 2, jollyGiftBag: 1 },
    85: { snowCrystal: 3 },
    90: { credit: 1800, gem: 4, shipCrate: 2, jollyGiftBag: 1 },
    95: { jollyGiftBag: 1 },
    100: { snowman: 1, credit: 8000, gem: 20, shipCrate: 6, upgradeCrate: 8, jollyGiftBag: 10 }
  };

  for (const [goal, rewards] of Object.entries(milestones)) rewards.stocking = Number(goal) <= 50 ? 2 : 3;

  const SNOWMAN_TOTAL = 150;
  const snowmanPercent = balls => balls * 100 / SNOWMAN_TOTAL;
  const flakesPerBall = AG.RECIPES.snowball.pattern.length;

  function reachedMilestones(built) {
    return Object.keys(milestones).map(Number).filter(goal => goal * SNOWMAN_TOTAL <= built * 100);
  }

  function readSnowmanClaims(saved, built) {
    const reached = reachedMilestones(built);
    // Old saves received each reached milestone automatically.
    return Array.isArray(saved) ? reached.filter(goal => saved.includes(goal)) : reached;
  }

  function claimMilestones(game, goals) {
    if (!goals.length || !game.canVisitBase() || !AG.snowSeason(game.now())) return false;
    const { snowmanClaims, hotChocolateClaims } = game.profile;
    const rewards = {};
    for (const goal of goals) {
      for (const [id, count] of Object.entries(milestones[goal])) {
        const claims = id === 'hotChocolate' ? hotChocolateClaims : snowmanClaims;
        if (!claims.includes(goal)) rewards[id] = (rewards[id] ?? 0) + count;
      }
    }
    const items = Object.entries(rewards);
    if (items.some(([id, count]) => !Number.isSafeInteger(game.itemCount(id) + count))) return false;

    for (const goal of goals) {
      if (!snowmanClaims.includes(goal)) snowmanClaims.push(goal);
      if (milestones[goal].hotChocolate && !hotChocolateClaims.includes(goal)) hotChocolateClaims.push(goal);
    }
    for (const [id, count] of items) {
      game.addItem(id, count);
      game.discoverItem(id, false);
    }
    game.save();
    for (const [id, count] of items) game.notify('loot', { type: id, amount: count });
    game.notify('celebration');
    return true;
  }

  Object.assign(AG.Game.prototype, {
    craftSnowballs(count = 1) {
      if (!this.canVisitBase() || !AG.snowSeason(this.now()) || !Number.isSafeInteger(count) ||
          count <= 0 || count > Math.floor(this.itemCount('snowflake') / flakesPerBall) ||
          !Number.isSafeInteger(this.itemCount('snowball') + count)) return false;
      this.profile.materials.snowflake -= count * flakesPerBall;
      this.addItem('snowball', count);
      this.discoverItem('snowball', false);
      this.save();
      return true;
    },

    buildSnowman(limit = SNOWMAN_TOTAL) {
      if (!this.canVisitBase() || !AG.snowSeason(this.now()) || !Number.isSafeInteger(limit) || limit < 1) return null;
      const start = this.profile.snowmanSnowballs;
      if (start < SNOWMAN_TOTAL / 2 && limit > 1) return false;
      const cost = Math.min(limit, SNOWMAN_TOTAL - start, this.itemCount('snowball'));
      if (!cost) return null;
      this.profile.materials.snowball -= cost;
      this.profile.snowmanSnowballs = start + cost;
      this.save();
      return true;
    },

    finishTestSnowmanMilestone(all = false) {
      if (!this.testing || !AG.snowSeason(this.now())) return null;
      const progress = snowmanPercent(this.profile.snowmanSnowballs);
      const next = all && progress < 100 ? 100 : Object.keys(milestones).map(Number).find(goal => goal > progress);
      if (!next) return null;
      this.profile.snowmanSnowballs = Math.ceil(next * SNOWMAN_TOTAL / 100);
      this.save();
      return next;
    },

    unclaimedSnowmanMilestones() {
      const { snowmanSnowballs, snowmanClaims, hotChocolateClaims } = this.profile;
      return reachedMilestones(snowmanSnowballs).filter(goal => !snowmanClaims.includes(goal) ||
        (milestones[goal].hotChocolate && !hotChocolateClaims.includes(goal)));
    },

    claimSnowmanMilestone(goal) {
      return this.unclaimedSnowmanMilestones().includes(goal) && claimMilestones(this, [goal]);
    },

    claimAllSnowmanMilestones() {
      return claimMilestones(this, this.unclaimedSnowmanMilestones());
    }
  });

  Object.assign(AG, { SNOWMAN_MILESTONES: milestones, SNOWMAN_TOTAL, snowmanPercent, flakesPerBall, readSnowmanClaims });
})();
