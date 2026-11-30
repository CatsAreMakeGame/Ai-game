(() => {
  'use strict';
  const AG = window.AG;
  const milestones = {
    5: { credit: 250 },
    10: { credit: 400, gem: 1, boostBundle: 1, jollyGiftBag: 1 },
    15: { snowCrystal: 1 },
    20: { credit: 600, gem: 2, upgradeBundle: 1, jollyGiftBag: 1 },
    25: { credit: 1200, gem: 3, boostBundle: 3, upgradeBundle: 2, jollyGiftBag: 2 },
    30: { credit: 800, gem: 2, boostBundle: 2, jollyGiftBag: 1 },
    35: { upgradeCrate: 1 },
    40: { credit: 1000, gem: 2, upgradeBundle: 2, jollyGiftBag: 1 },
    45: { snowCrystal: 2 },
    50: { credit: 3000, gem: 8, upgradeCrate: 3, shipCrate: 2, jollyGiftBag: 5 },
    55: { boostBundle: 3 },
    60: { credit: 1200, gem: 3, upgradeBundle: 2, jollyGiftBag: 1 },
    65: { shipCrate: 1 },
    70: { credit: 1400, gem: 3, boostBundle: 3, jollyGiftBag: 1 },
    75: { credit: 3500, gem: 9, enemyCrate: 3, upgradeBundle: 5, jollyGiftBag: 2 },
    80: { credit: 1600, gem: 4, upgradeCrate: 2, jollyGiftBag: 1 },
    85: { snowCrystal: 3 },
    90: { credit: 1800, gem: 4, shipCrate: 2, jollyGiftBag: 1 },
    95: { jollyGiftBag: 1 },
    100: { snowman: 1, christmasTrail: 1, credit: 8000, gem: 20, shipCrate: 6, upgradeCrate: 8, jollyGiftBag: 10 }
  };

  for (const [goal, rewards] of Object.entries(milestones)) rewards.stocking = Number(goal) <= 50 ? 2 : 3;

  const SNOWMAN_TOTAL = 150;
  const snowmanPercent = balls => balls * 100 / SNOWMAN_TOTAL;
  const flakesPerBall = AG.RECIPES.snowball.pattern.length;

  function readSnowmanClaims(saved, built) {
    const reached = Object.keys(milestones).map(Number).filter(goal => goal <= snowmanPercent(built));
    // Old saves received each reached milestone automatically.
    return Array.isArray(saved) ? reached.filter(goal => saved.includes(goal)) : reached;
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
      const cost = Math.min(limit, SNOWMAN_TOTAL - start, this.itemCount('snowball'));
      if (!cost) return null;
      this.profile.materials.snowball -= cost;
      this.profile.snowmanSnowballs = start + cost;
      this.save();
      return true;
    },

    claimSnowmanMilestone(goal) {
      const rewards = milestones[goal];
      const { snowmanSnowballs, snowmanClaims } = this.profile;
      if (!this.canVisitBase() || !AG.snowSeason(this.now()) || !Number.isInteger(goal) ||
          !rewards || goal > snowmanPercent(snowmanSnowballs) || snowmanClaims.includes(goal) ||
          Object.entries(rewards).some(([id, count]) => !Number.isSafeInteger(this.itemCount(id) + count))) return false;
      snowmanClaims.push(goal);
      for (const [id, count] of Object.entries(rewards)) {
        this.addItem(id, count);
        this.discoverItem(id, false);
      }
      this.save();
      for (const [id, count] of Object.entries(rewards)) this.notify('loot', { type: id, amount: count });
      this.notify('celebration');
      return true;
    }
  });

  Object.assign(AG, { SNOWMAN_MILESTONES: milestones, SNOWMAN_TOTAL, snowmanPercent, flakesPerBall, readSnowmanClaims });
})();
