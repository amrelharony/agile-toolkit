// All joint locations are in review cell 3, the open-palmed pose. Keep
// the original clothing, hands, smile and silhouette. No extra image load.
type Axis = { x: number; y: number; z: number };
const zero = (): Axis => ({ x: 0, y: 0, z: 0 });
const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** Integrate each angular rate separately. The eyes arrive first, the heel last. */
export function createBalance() {
  const arc = zero(),
    held = zero(),
    eyes = zero(),
    head = zero(),
    hands = zero(),
    feet = zero();
  return {
    eyes,
    head,
    hands,
    feet,
    reset() {
      for (const v of [arc, held, eyes, head, hands, feet]) v.x = v.y = v.z = 0;
    },
    tick(speed: Axis | null, seconds: number) {
      const dt = Math.max(0, Math.min(0.075, seconds));
      let amount = 0;
      for (const axis of ["x", "y", "z"] as const) {
        const v = speed?.[axis] ?? 0;
        if (Math.abs(v) > 0.036) {
          held[axis] = 0.38;
          arc[axis] = clamp(arc[axis] * Math.exp(-dt * 1.4) + v * dt * 5.8);
        } else {
          held[axis] -= dt;
          if (held[axis] < 0) arc[axis] *= Math.exp(-dt * 4.7);
        }
        const target = clamp(arc[axis] * 0.91 + v * 0.62);
        const follow = (a: Axis, value: number, time: number) => {
          a[axis] += (value - a[axis]) * (1 - Math.exp(-dt / time));
        };
        follow(eyes, target, 0.04);
        follow(head, target, 0.115);
        follow(hands, target, 0.16);
        follow(feet, target, 0.228);
        amount = Math.max(amount, Math.abs(eyes[axis]), Math.abs(feet[axis]));
      }
      return amount;
    },
  };
}

export function paintBalance(
  c: CanvasRenderingContext2D,
  sheet: HTMLImageElement,
  pose: ReturnType<typeof createBalance>,
  now: number
) {
  const { eyes, head, hands, feet } = pose;
  const part = (x: number, y: number, w: number, h: number) =>
    c.drawImage(sheet, 576 + x, 1664 + y, w, h, x, y, w, h);
  function layer(body: () => void) {
    c.save();
    body();
    c.restore();
  }
  function pivot(x: number, y: number, degrees: number) {
    c.translate(x, y);
    c.rotate((degrees * Math.PI) / 180);
    c.translate(-x, -y);
  }
  function mask(points: number[]) {
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.closePath();
    c.clip();
  }
  function line(path: string, color: string, width: number) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke(new Path2D(path));
  }
  function oval(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.setTransform(c.canvas.width / 192, 0, 0, c.canvas.height / 208, 0, 0);
  c.save();
  c.clearRect(0, 0, 192, 208);
  c.lineCap = "round";
  const weight = clamp(feet.x + feet.z * 0.72),
    turn = clamp(head.x + head.z * 0.38);
  const hip = 5 * weight;
  const down = Math.abs(weight) * 2.7 + Math.max(0, feet.y) * 4.7;
  // Each thigh ends where the corresponding shin begins. The supporting
  // sole stays on the floor, only the unloaded heel rises around its toe.
  for (const side of [-1, 1]) {
    const knee = weight * 3 + side * (down * 0.65 + Math.abs(feet.y) * 2.4);
    const rise = Math.max(0, -side * weight) * 3.5 + Math.max(0, -feet.y) * 1.8;
    const x = side < 0 ? 60 : 94;
    layer(() => {
      pivot(side < 0 ? 66 : 127, 200, (side * rise * 10) / 3);
      part(x, 187, 34, 19);
    });
    layer(() => {
      c.translate(knee, 167 + down * 0.45);
      c.transform(1, 0, -knee / 23, 1 - (down * 0.45 + rise) / 23, 0, 0);
      partWithOrigin(x, 166, 34, 25, 167);
    });
    layer(() => {
      c.translate(hip, 140 + down);
      c.transform(1, 0, (knee - hip) / 27, 1 - (down * 0.55) / 27, 0, 0);
      partWithOrigin(x, 140, 34.9, 28, 140);
    });
  }
  function partWithOrigin(x: number, y: number, w: number, h: number, origin: number) {
    c.translate(0, -origin);
    part(x, y, w, h);
  }
  // The waist spans both legs. The lanyard, collar and shoulders move as one.
  c.translate(hip, down);
  part(70, 126, 50, 20);
  pivot(94, 130, turn * 4 + head.z * 3);
  oval(75, 96, 6.2, 8.2, "#b7c752");
  oval(112, 96, 6.2, 8.2, "#b7c752");
  oval(115, 93, 3.8, 4.6, "#b7c752");
  oval(94, 82, 10.4, 8.1, "#a76139");
  for (const side of [-1, 1])
    layer(() => {
      const left = side < 0;
      const reach = clamp(-side * (hands.x + hands.z * 0.85) + hands.y * 0.78);
      pivot(left ? 74 : 115, 96, side * (reach * 23 - 5));
      mask(
        left
          ? [29, 76, 74, 84, 75, 104, 73, 124, 68, 129, 28, 129]
          : [115, 84, 162, 76, 162, 129, 120, 129, 115, 121, 114, 104]
      );
      layer(() => {
        mask(
          left
            ? [57, 80, 79, 80, 79, 129, 58, 129, 60, 120, 61, 114]
            : [113, 80, 132, 80, 128, 114, 130, 120, 131, 129, 113, 129]
        );
        part(left ? 58 : 114, 83, 18, 44);
      });
      const wrist = left ? 62 : 128;
      pivot(wrist, 118, side * reach * 13);
      const open = 1 + 0.15 * reach;
      c.translate(wrist, 118);
      c.scale(open, 1);
      c.translate(-wrist, -118);
      layer(() => {
        mask(
          left
            ? [42, 105, 56, 105, 64, 114, 64, 126, 42, 126]
            : [134, 105, 150, 105, 150, 126, 125, 126, 125, 115]
        );
        part(left ? 42 : 125, 106.5, left ? 23 : 24, 19.5);
      });
      // Fine creases run out towards the fingertips, following wrist flexion.
      if (!left) {
        c.translate(190, 0);
        c.scale(-1, 1);
      }
      line("M47 119 Q50 120 53 119 M49 121 Q51 122 54 121", "#874029", 0.65);
    });
  layer(() => {
    mask([
      42, 0, 149, 0, 149, 80, 115, 87, 114, 103, 115, 125, 122, 132, 64, 132, 74, 124, 74, 103, 73,
      88, 42, 80,
    ]);
    part(66, 81, 56, 50);
  });
  c.translate(turn * 1.65, head.y * 2.3);
  pivot(94, 82, 5 + turn * 8 + head.z * 6);
  c.translate(94, 80);
  c.transform(1, 0, -head.x * 0.057, 1 - Math.abs(head.y) * 0.035, 0, 0);
  c.translate(-94, -80);
  layer(() => {
    mask([59, 18, 123, 18, 123, 75, 104, 79, 96, 83, 84, 82, 75, 77, 59, 74]);
    part(59, 18, 64, 67);
  });
  const gx = clamp(eyes.x + eyes.z * 0.57),
    gy = eyes.y;
  const blink = Math.min(1, Math.abs((now % 3170) - 1130) / 82);
  for (const side of [-1, 1])
    layer(() => {
      c.translate(side < 0 ? 83.4 : 101, side < 0 ? 55.4 : 53.3);
      c.rotate(-0.12);
      // Retain the photographed brow and the soft shadow of the socket.
      const raised = Math.max(0, -gy) * 0.8 + Math.max(0, gx * side) * 0.56;
      line(`M-4 ${-2.55 - raised} q3.6 ${-1.25 + gy * 0.5} 8 -.1`, "rgba(63,32,18,.54)", 1.15);
      const aperture = blink * (1.43 - gy * 0.16);
      oval(0, 0, 4.1, 1.85, "rgba(191,116,75,.58)");
      oval(0, 0, 3.75, aperture, "#e0c5ae");
      layer(() => {
        c.clip();
        oval(gx * 1.35, gy * 0.88, 2.14, 2.08, "#352016");
        oval(gx * 1.35 - 0.55, gy * 0.88 - 0.5, 0.46, 0.46, "#ffebd5");
      });
      line(`M-3.95 .25 Q0 ${-aperture * 1.94} 3.85 -.2`, "#48261b", 0.89);
    });
  // Open the smile into the pitch, keeping the dimples in place.
  c.translate(93, 70);
  const grin = clamp(-head.y + 0.36 * Math.abs(head.x));
  c.scale(1, 1 + 0.21 * grin);
  c.translate(-93, -70);
  c.beginPath();
  c.ellipse(93, 70.5, 11, 5.8, -0.12, 0, Math.PI * 2);
  c.clip();
  part(81, 64, 24, 14);
  c.restore();
}
