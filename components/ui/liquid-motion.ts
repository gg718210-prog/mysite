export type LiquidDrop = { x: number; y: number; width: number; radius: number; scale: number };
type Body = { x: number; speed: number };
type Bead = { horizontal: Body; vertical: Body; radius: number; age: number };

function settle(body: Body, destination: number, rate: number, dt: number) {
  const distance = body.x - destination;
  const slope = body.speed + rate * distance;
  const decay = Math.exp(-rate * dt);
  body.x = destination + (distance + slope * dt) * decay;
  body.speed = (body.speed - slope * rate * dt) * decay;
}

export function createLiquidMotion() {
  const head = { x: 0, speed: 0 };
  const tail = { x: 0, speed: 0 };
  let target: LiquidDrop | undefined;
  let width = 0;
  let age = 0;
  let longJump = false;
  let split = false;
  let beads: Bead[] = [];

  function snap(next: LiquidDrop) {
    target = next;
    head.x = tail.x = next.x;
    head.speed = tail.speed = 0;
    width = next.width;
    age = 0;
    longJump = split = false;
    beads = [];
  }

  return {
    snap,
    move(next: LiquidDrop, across: boolean) {
      if (!target) {
        snap(next);
        return;
      }

      // On a rapid change of direction, the nearer lobe becomes the leading one.
      if (Math.abs(tail.x - next.x) < Math.abs(head.x - next.x)) {
        const formerHead = { ...head };
        Object.assign(head, tail);
        Object.assign(tail, formerHead);
      }
      target = next;
      age = 0;
      longJump = across;
      split = false;
      beads = [];
    },
    step(dt: number) {
      if (!target) return { moving: false, merged: false };
      const { x, y, width: targetWidth } = target;
      age += dt;
      settle(head, x, 25, dt);
      settle(tail, x, longJump ? 15 : 19, longJump && age < .046 ? dt * .12 : dt);
      width += (targetWidth - width) * (1 - Math.exp(-dt * 22));

      const separation = Math.abs(head.x - tail.x);
      if (longJump && !split && separation > Math.min(42, width * .54)) {
        split = true;
        beads = [.28, .5, .72].map((fraction, index) => ({
          horizontal: { x: tail.x + (head.x - tail.x) * fraction, speed: (tail.speed + head.speed) * .24 },
          vertical: { x: y + [-2, 4, -4][index], speed: [-13, 9, -5][index] },
          radius: 4.5 - index * .42,
          age: 0,
        }));
      }

      const hadBeads = beads.length > 0;
      beads = beads.filter(bead => {
        bead.age += dt;
        settle(bead.horizontal, x, 17, dt);
        settle(bead.vertical, y, 17, dt);
        if (bead.age > .08 && Math.abs(bead.horizontal.x - x) < targetWidth * .34) {
          bead.radius -= dt * 38;
        }
        return bead.radius > .55;
      });

      const moving = Math.abs(head.x - x) > .3 || Math.abs(tail.x - x) > .3
        || Math.abs(width - targetWidth) > .25 || beads.length > 0;
      const merged = hadBeads && beads.length === 0;
      if (!moving) snap(target);
      return { moving, merged };
    },
    drops(): LiquidDrop[] {
      if (!target) return [];
      const { y, radius } = target;
      const spread = Math.abs(head.x - tail.x);
      const scale = 1 - .16 * Math.min(Math.abs(head.speed) / 1000, 1);
      if (!split || (spread < 10 && beads.length === 0)) {
        return [{ x: (head.x + tail.x) / 2, y, radius, width: width + spread * .67, scale }];
      }

      const thinning = Math.min(spread / width, 1);
      return [
        { x: head.x, y, width: width * (1 - .30 * thinning), radius: radius * (1 - .13 * thinning), scale },
        { x: tail.x, y, width: width * (1 - .54 * thinning), radius: radius * (1 - .41 * thinning), scale },
        ...beads.map(({ horizontal, vertical, radius }) => ({
          x: horizontal.x, y: vertical.x, width: radius * 2, radius, scale: 1,
        })),
      ];
    },
  };
}
