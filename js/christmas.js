(() => {
  'use strict';
  const AG = window.AG;
  const milestones = {
    5: { credit: 250 },
    10: { credit: 400, gem: 1, boostBundle: 1 },
    15: { snowCrystal: 1 },
    20: { credit: 600, gem: 2, upgradeBundle: 1 },
    25: { credit: 1200, gem: 3, boostBundle: 3, upgradeBundle: 2, jollyGiftBag: 1 },
    30: { credit: 800, gem: 2, boostBundle: 2 },
    35: { upgradeCrate: 1 },
    40: { credit: 1000, gem: 2, upgradeBundle: 2 },
    45: { snowCrystal: 2 },
    50: { credit: 3000, gem: 8, upgradeCrate: 3, shipCrate: 2, jollyGiftBag: 2, snowman: 1 },
    55: { boostBundle: 3 },
    60: { credit: 1200, gem: 3, upgradeBundle: 2 },
    65: { shipCrate: 1 },
    70: { credit: 1400, gem: 3, boostBundle: 3 },
    75: { credit: 3500, gem: 9, enemyCrate: 3, upgradeBundle: 5, jollyGiftBag: 3 },
    80: { credit: 1600, gem: 4, upgradeCrate: 2 },
    85: { snowCrystal: 3 },
    90: { credit: 1800, gem: 4, shipCrate: 2 },
    95: { jollyGiftBag: 1 },
    100: { santa: 1, christmasTrail: 1, credit: 8000, gem: 20, shipCrate: 6, upgradeCrate: 8, jollyGiftBag: 5 }
  };

  const snowballCost = percent => percent <= 25 ? 3 : percent <= 50 ? 2 : 1;
  const flakesPerBall = AG.RECIPES.snowball.pattern.length;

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

    snowmanTarget(budget = this.itemCount('snowball'), max = 100) {
      let percent = this.profile.snowmanProgress;
      let cost = 0;
      while (percent < max && cost + snowballCost(percent + 1) <= budget) {
        percent++;
        cost += snowballCost(percent);
      }
      return { percent, cost };
    },

    buildSnowman(max = 100) {
      if (!this.canVisitBase() || !AG.snowSeason(this.now()) || ![1, 100].includes(max)) return null;
      const start = this.profile.snowmanProgress;
      const { percent, cost } = this.snowmanTarget(this.itemCount('snowball'), max === 1 ? start + 1 : 100);
      if (!cost) return null;
      const rewards = {};
      for (let i = start + 1; i <= percent; i++) {
        for (const [id, count] of Object.entries(milestones[i] ?? {})) rewards[id] = (rewards[id] ?? 0) + count;
      }
      if (Object.entries(rewards).some(([id, count]) => !Number.isSafeInteger(this.itemCount(id) + count))) return null;
      this.profile.materials.snowball -= cost;
      this.profile.snowmanProgress = percent;
      for (const [id, count] of Object.entries(rewards)) {
        this.addItem(id, count);
        this.discoverItem(id, false);
        this.notify('loot', { type: id, amount: count });
      }
      this.save();
      if (Object.keys(rewards).length) this.notify('celebration');
      return { percent, rewards };
    }
  });

  Object.assign(AG, { SNOWMAN_MILESTONES: milestones, snowballCost, flakesPerBall });
})();
