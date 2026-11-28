export function populateBody(emit, bodyS, geos) {
  if (bodyS === 10) {
    emit('skin', geos.torso, 0, 0, 0, 1.03, 1.0, 0.85);
    emit('body', geos.banyanCloth, 0, 0, 0, 1.0, 1.0, 1.0);
    emit('skin', geos.neck, 0, 0.495, 0.004, 1, 1, 1);
    return;
  }

  const isOpenJacket = bodyS === 4 || bodyS === 8;
  emit(isOpenJacket ? 'white' : 'body', geos.torso, 0, 0, 0, 1.04, 1.0, 0.86);

  if (bodyS === 2) {
    emit('bodyTrim', geos.hoodCollar, 0, 0.454, -0.02, 1, 1, 1, Math.PI / 2 + 0.18, 0, 0);
    emit('bodyTrim', geos.sphere, 0, 0.365, -0.165, 0.135, 0.085, 0.08, -0.25, 0, 0);
    emit('bodyTrim', geos.box, 0, 0.115, 0.198, 0.2, 0.095, 0.032, -0.08, 0, 0);
    [-0.045, 0.045].forEach((dx) => {
      emit('white', geos.cyl, dx, 0.365, 0.182, 0.008, 0.09, 0.008, -0.14, 0, 0);
    });
  } else if (bodyS === 3) {
    emit('white', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('white', geos.box, 0, 0.25, 0.194, 0.022, 0.34, 0.022, -0.14, 0, 0);
  } else if (bodyS === 4 || bodyS === 8) {
    emit('body', geos.vestShell, 0, 0, 0, 1.05, 1.0, 0.88);
    emit('white', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    if (bodyS === 8) {
      emit('bodyTrim', geos.collar, 0, 0.44, 0.004, 1.18, 1.18, 1.4, Math.PI / 2, 0, 0);
    }
  } else if (bodyS === 5) {
    emit('bodyTrim', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('white', geos.torsoBand, 0, 0, 0, 1.05, 1.0, 0.87);
  } else if (bodyS === 6) {
    emit('white', geos.collar, 0, 0.452, 0.005, 1.04, 1.04, 1.18, Math.PI / 2, 0, 0);
    emit('white', geos.box, 0, 0.38, 0.18, 0.048, 0.105, 0.022, -0.18, 0, 0);
  } else if (bodyS === 7) {
    emit('white', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
    emit('bodyTrim', geos.vestShell, 0, 0, 0, 1.05, 0.72, 0.88);
    [-0.088, 0.088].forEach((sx) => {
      emit('bodyTrim', geos.box, sx, 0.375, 0.01, 0.045, 0.14, 0.28);
    });
  } else if (bodyS === 9) {
    emit('body', geos.cyl, 0, 0.472, 0.004, 0.072, 0.068, 0.072);
    emit('bodyTrim', geos.scarfRing, 0, 0.455, 0.008, 1.04, 1.04, 1.04, Math.PI / 2 + 0.08, 0, 0);
    emit('bodyTrim', geos.box, 0.055, 0.355, 0.185, 0.068, 0.145, 0.032, -0.22, 0.1, 0.06);
  } else {
    emit('bodyTrim', geos.collar, 0, 0.452, 0.005, 1, 1, 1, Math.PI / 2, 0, 0);
  }

  emit('skin', geos.neck, 0, 0.495, 0.004, 1, 1, 1);
}

export function populateWrist(emit, style, geos) {
  if (style === 0) return;

  const addRightWatch = (thick = 0.012, dialSize = 0.038, bandKey = 'wrist') => {
    emit(bandKey, geos.strap, 0.232, 0.109, 0.181, 1, 1, thick / 0.012, 0.72, -0.36, 0.24);
    emit('dark', geos.box, 0.232, 0.145, 0.155, dialSize, dialSize, 0.018, 0.72, -0.36, 0.24);
  };

  const addBeadedBracelet = (side = 1) => {
    const cx = side * 0.232;
    const cy = 0.11;
    const cz = 0.18;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      emit(
        'wrist',
        geos.sphereLo,
        cx + Math.cos(a) * 0.042,
        cy + Math.sin(a) * 0.032,
        cz + Math.sin(a) * 0.024,
        0.014,
        0.014,
        0.014
      );
    }
  };

  if (style === 1) {
    addRightWatch(0.012, 0.036, 'wrist');
  } else if (style === 2) {
    addRightWatch(0.014, 0.044, 'dark');
    emit('wrist', geos.box, 0.232, 0.147, 0.154, 0.03, 0.03, 0.022, 0.72, -0.36, 0.24);
  } else if (style === 3) {
    addBeadedBracelet(1);
  } else if (style === 4) {
    emit('wrist', geos.strap, 0.234, 0.114, 0.176, 1.02, 1.02, 0.72, 0.72, -0.36, 0.24);
    emit('wristTrim', geos.strap, 0.228, 0.103, 0.186, 1.02, 1.02, 0.72, 0.72, -0.36, 0.24);
  } else if (style === 5) {
    emit('wrist', geos.strap, 0.232, 0.112, 0.178, 1.06, 1.06, 1.75, 0.72, -0.36, 0.24);
  } else if (style === 6) {
    emit('wrist', geos.strap, 0.232, 0.11, 0.18, 1.02, 1.02, 1.25, 0.72, -0.36, 0.24);
    emit('wrist', geos.strap, -0.232, 0.11, 0.18, 1.02, 1.02, 1.25, 0.72, 0.36, -0.24);
  } else if (style === 7) {
    addRightWatch(0.012, 0.036, 'wrist');
    addBeadedBracelet(-1);
  }
}

export function populateLegs(emit, legS, geos) {
  const isTowel = legS === 7;
  const isUnderwear = legS === 8;
  const bareLegs = legS === 4 || legS === 5 || isTowel || isUnderwear;
  const thighKey = isTowel || isUnderwear ? 'skin' : 'legs';
  const shinKey = bareLegs ? 'skin' : legS === 6 ? 'dark' : 'legs';

  emit(isTowel ? 'skin' : 'legs', geos.sphere, 0, 0.095, -0.015, 0.214, 0.098, 0.178);
  emit(thighKey, geos.thighR, 0, 0, 0, 1, 1, 1);
  emit(thighKey, geos.thighL, 0, 0, 0, 1, 1, 1);
  emit(shinKey, geos.shinR, 0, 0, 0, 1, 1, 1);
  emit(shinKey, geos.shinL, 0, 0, 0, 1, 1, 1);

  if (legS === 1 || legS === 2 || legS === 3) {
    emit('legsTrim', geos.cuff, 0.062, 0.082, 0.315, 1.1, 1.1, 1.1, 0, 1.12, 0);
    emit('legsTrim', geos.cuff, -0.036, 0.068, 0.202, 1.1, 1.1, 1.1, 0, -1.24, 0);
  } else if (legS === 6) {
    emit('legs', geos.skirtFlare, 0, 0.035, 0, 1, 1, 1);
  } else if (isTowel) {
    emit('legs', geos.towelWrap, 0, 0.01, -0.01, 1.02, 1.0, 0.88);
    emit('legsTrim', geos.towelRoll, 0, 0.195, -0.01, 1.02, 0.88, 1.0, Math.PI / 2, 0, 0);
    emit('legsTrim', geos.box, 0.055, 0.108, 0.215, 0.095, 0.155, 0.025, 0.05, 0.22, 0.08);
  } else if (isUnderwear) {
    emit('legs', geos.boxerL, 0, 0, 0, 1, 1, 1);
    emit('legs', geos.boxerR, 0, 0, 0, 1, 1, 1);
    emit('white', geos.towelRoll, 0, 0.155, -0.01, 0.94, 0.84, 0.85, Math.PI / 2, 0, 0);
  }

  const isBarefoot = legS === 1 || legS === 4 || isTowel || isUnderwear;
  const footKey = isBarefoot ? 'skin' : 'sock';
  [
    [0.096, 0.064, 0.32, 0.05, 1.12, -0.1],
    [-0.076, 0.054, 0.202, 0.04, -1.24, 0.08]
  ].forEach(([fx, fy, fz, rx, ry, rz]) => {
    emit(footKey, geos.foot, fx, fy, fz, 0.86, 0.72, 0.92, Math.PI / 2 + rx, ry, rz);
  });

  if (!isBarefoot) {
    if (legS === 2) {
      emit('sock', geos.cuff, 0.068, 0.08, 0.316, 1.05, 1.05, 1.05, 0, 1.12, 0);
      emit('sock', geos.cuff, -0.042, 0.066, 0.202, 1.05, 1.05, 1.05, 0, -1.24, 0);
    } else {
      emit('sock', geos.sockShinR, 0, 0, 0, 1, 1, 1);
      emit('sock', geos.sockShinL, 0, 0, 0, 1, 1, 1);
      const trimKey = legS === 5 ? 'dark' : 'sock';
      emit(trimKey, geos.cuff, -0.095, 0.098, 0.292, 1.18, 1.18, 1.18, 0, 1.4, 0);
      emit(trimKey, geos.cuff, 0.105, 0.075, 0.204, 1.18, 1.18, 1.18, 0, -1.52, 0);
    }
  }
}

export function populateArms(emit, bodyS, wristS, geos) {
  const isSleeveless = bodyS === 10;
  const shortSleeves = bodyS === 1 || bodyS === 6 || bodyS === 7;
  const armKey = bodyS === 3 || bodyS === 8 ? 'white' : 'body';

  if (isSleeveless) {
    emit('skin', geos.armL, 0, 0, 0, 1, 1, 1);
    emit('skin', geos.armR, 0, 0, 0, 1, 1, 1);
  } else if (shortSleeves) {
    emit(armKey, geos.sleeveL, 0, 0, 0, 1, 1, 1);
    emit(armKey, geos.sleeveR, 0, 0, 0, 1, 1, 1);
    emit('skin', geos.forearmL, 0, 0, 0, 1, 1, 1);
    emit('skin', geos.forearmR, 0, 0, 0, 1, 1, 1);
  } else {
    emit(armKey, geos.longSleeveL, 0, 0, 0, 1, 1, 1);
    emit(armKey, geos.longSleeveR, 0, 0, 0, 1, 1, 1);
    emit('skin', geos.wristSkinL, 0, 0, 0, 1, 1, 1);
    emit('skin', geos.wristSkinR, 0, 0, 0, 1, 1, 1);
  }

  [-1, 1].forEach((side) => {
    emit(
      'skin',
      geos.sphere,
      side * 0.222,
      0.094,
      0.198,
      0.046,
      0.034,
      0.054,
      0.28,
      -side * 0.42,
      0
    );
    emit('skin', geos.sphereLo, side * 0.188, 0.09, 0.21, 0.02, 0.019, 0.03, 0.28, side * 0.13, 0);
  });

  populateWrist(emit, wristS, geos);
}
