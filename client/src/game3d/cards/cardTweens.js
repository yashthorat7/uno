import { tmpE1, tmpQ1 } from '../core/scratch.js';

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function evalCubicBezier(a, b, arcHeight, u, out) {
  const inv = 1 - u;
  const maxY = a.y > b.y ? a.y : b.y;
  const c1x = a.x + (b.x - a.x) * 0.3;
  const c1y = maxY + arcHeight;
  const c1z = a.z + (b.z - a.z) * 0.3;
  const c2x = a.x + (b.x - a.x) * 0.72;
  const c2y = maxY + arcHeight * 0.85;
  const c2z = a.z + (b.z - a.z) * 0.72;
  const b0 = inv * inv * inv;
  const b1 = 3 * inv * inv * u;
  const b2 = 3 * inv * u * u;
  const b3 = u * u * u;

  out.set(
    b0 * a.x + b1 * c1x + b2 * c2x + b3 * b.x,
    b0 * a.y + b1 * c1y + b2 * c2y + b3 * b.y,
    b0 * a.z + b1 * c1z + b2 * c2z + b3 * b.z
  );
}

export function stepCardTweens(activeTweens, dt, scene, resolveTargetWorld) {
  for (let i = activeTweens.length - 1; i >= 0; i--) {
    const tw = activeTweens[i];
    tw.t += dt;
    const p = Math.min(1, tw.t / tw.dur);

    if (tw.targetCardId >= 0) {
      resolveTargetWorld(tw.targetCardId, tw.ePos, tw.eQuat);
    }

    if (tw.bounceIllegal) {
      if (p < 0.36) {
        const u = easeOutCubic(p / 0.36);
        evalCubicBezier(tw.sPos, tw.ePos, tw.arcHeight, u, tw.mesh.position);
        tw.mesh.quaternion.copy(tw.sQuat).slerp(tw.eQuat, u);
        tw.mesh.scale.lerpVectors(tw.sScale, tw.eScale, u);
      } else if (p < 0.64) {
        if (!tw.midFired) {
          tw.midFired = true;
          tw.onMidPoint?.();
        }
        const s = (p - 0.36) / 0.28;
        const shake = Math.sin(s * Math.PI * 5) * 0.022 * (1 - s * 0.3);
        tw.mesh.position.copy(tw.ePos);
        tw.mesh.position.x += shake;
        tw.mesh.position.y += 0.016 + 0.018 * Math.sin(s * Math.PI);
        tw.mesh.scale.copy(tw.eScale);
        tmpE1.set(0, 0, shake * 4.2, 'YXZ');
        tmpQ1.setFromEuler(tmpE1);
        tw.mesh.quaternion.copy(tw.eQuat).multiply(tmpQ1);
      } else {
        const u = easeInOutCubic((p - 0.64) / 0.36);
        evalCubicBezier(tw.ePos, tw.sPos, tw.arcHeight * 0.62, u, tw.mesh.position);
        tw.mesh.quaternion.copy(tw.eQuat).slerp(tw.sQuat, u);
        tw.mesh.scale.lerpVectors(tw.eScale, tw.sScale, u);
      }
    } else {
      const u = easeInOutCubic(p);
      evalCubicBezier(tw.sPos, tw.ePos, tw.arcHeight, u, tw.mesh.position);
      tw.mesh.quaternion.copy(tw.sQuat).slerp(tw.eQuat, u);
      tw.mesh.scale.lerpVectors(tw.sScale, tw.eScale, u);

      const bank = Math.sin(u * Math.PI);
      if (tw.flipMidAir || tw.bankAmt) {
        tmpE1.set(0, tw.flipMidAir ? bank * 0.28 : 0, bank * tw.bankAmt, 'YXZ');
        tmpQ1.setFromEuler(tmpE1);
        tw.mesh.quaternion.multiply(tmpQ1);
      }
    }

    if (p >= 1) {
      scene.remove(tw.mesh);
      activeTweens.splice(i, 1);
      tw.onDone?.();
    }
  }
}
