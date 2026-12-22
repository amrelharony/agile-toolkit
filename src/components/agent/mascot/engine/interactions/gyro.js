// DeviceMotion reports degrees per second, not angles. Track one coherent
// arc at a time. The short-lived vector also drives fine gaze and balance.
function createGyro() {
  const vector = { x: 0, y: 0, z: 0 };
  let previous = -Infinity,
    live = -Infinity,
    screenAngle = 0;
  let axis = "",
    arc = 0,
    peak = 0,
    started = 0,
    count = 0;
  let quietSince = 0,
    blockedUntil = 0,
    settling = false;
  function endArc() {
    axis = "";
    arc = peak = count = 0;
  }
  function reset() {
    vector.x = vector.y = vector.z = 0;
    previous = live = -Infinity;
    quietSince = blockedUntil = 0;
    settling = false;
    endArc();
  }
  function smooth(value, speed, mix) {
    const target = Math.sign(speed) * Math.min(1, Math.max(0, Math.abs(speed) - 7) / 88);
    return value + (target - value) * mix;
  }
  function sample(rate, now, angle = 0) {
    if (
      !rate ||
      !Number.isFinite(now) ||
      ![rate.alpha, rate.beta, rate.gamma].some(Number.isFinite)
    )
      return null;
    const gap = now - previous;
    if (gap < 1) return null;
    if (screenAngle !== angle || gap > 170) {
      endArc();
      vector.x = vector.y = vector.z = 0;
      if (screenAngle !== angle && Number.isFinite(previous)) blockedUntil = now + 600;
      screenAngle = angle;
    }
    previous = now;
    const dt = gap > 170 ? 0 : Math.min(48, gap);
    const theta = (angle * Math.PI) / 180,
      c = Math.cos(theta),
      s = Math.sin(theta);
    const beta = Number.isFinite(rate.beta) ? rate.beta : 0;
    const gamma = Number.isFinite(rate.gamma) ? rate.gamma : 0;
    const x = gamma * c + beta * s;
    const y = beta * c - gamma * s;
    const z = Number.isFinite(rate.alpha) ? -rate.alpha : 0;
    const magnitude = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
    if (magnitude > 720) {
      endArc();
      return null;
    }
    if (magnitude >= 7) live = now;
    const mix = 1 - Math.exp(-dt / 72);
    vector.x = smooth(vector.x, x, mix);
    vector.y = smooth(vector.y, y, mix);
    vector.z = smooth(vector.z, z, mix);

    // Suppress the trip back to centre. A sustained spin gets one response.
    if (magnitude < 15) {
      if (!quietSince) quietSince = now;
      if (now - quietSince > 140) {
        settling = false;
        endArc();
      }
      return null;
    }
    quietSince = 0;
    if (settling || now < blockedUntil || !dt) return null;
    const next = Math.abs(z) === magnitude ? "z" : Math.abs(x) === magnitude ? "x" : "y";
    const speed = next === "z" ? z : next === "x" ? x : y;
    if (axis !== next || speed * arc < 0 || now - started > 720) {
      endArc();
      started = now;
      axis = next;
    }
    arc += (speed * dt) / 1000;
    peak = Math.max(peak, magnitude);
    count++;
    const quick = axis === "z" && peak >= 195;
    if (count < 4 || now - started < 50 || peak < 85 || Math.abs(arc) < (quick ? 55 : 43))
      return null;
    const right = arc > 0;
    const gesture = quick
      ? "twist"
      : axis === "z"
        ? right
          ? "turn-right"
          : "turn-left"
        : axis === "x"
          ? right
            ? "sweep-right"
            : "sweep-left"
          : right
            ? "pitch-forward"
            : "pitch-back";
    endArc();
    blockedUntil = now + 2600;
    settling = true;
    return gesture;
  }
  return { sample, vector, reset, active: (now) => now - live < 530 };
}
export { createGyro };
