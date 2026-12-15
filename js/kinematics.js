/**
 * Closed-loop mechanical kinematics, coordinate layout, and live engineering
 * validation rules for the Soldier Nutcracker. All dimensions in metric mm.
 */

const N_TO_LBF = 0.224808943;

/**
 * Rotate a 2D offset (dz, dy) around the pivot by angle theta (radians).
 * Positive theta rotates +Z (front jaw) UP (+Y) and -Y (rear trigger) FORWARD (+Z).
 */
export function rotateAroundPivot(dz, dy, theta) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return {
    dz: dz * c - dy * s,
    dy: dz * s + dy * c,
  };
}

/**
 * Compute full chassis coordinates, linkage kinematics, and validation checks.
 */
export function computeKinematics(params) {
  const {
    handleArmLength,
    jawRearRadius,
    jawLength,
    gapFrontOpen,
    gapRearOpen,
    jawStrokeMid,
    handleSpanClosed,
    pivotPinDia,
    bushingOd,
    pivotLossPct,
    walnutCrackForceN,
    heavyPlateThick,
    cheekPlateThick,
    jawPlateThick,
    plasmaKerf,
    slotClearance,
    soldierHeight,
    torsoWidth,
    torsoDepth,
    shoulderWidth,
    shoulderToWaist,
    armLength,
    inseam,
    baseWidth,
    baseDepth,
    overlayThick,
    includeTunicOverlay,
  } = params;

  // Vertical stack (Y=0 is bottom of steel base plate)
  const baseTopY = heavyPlateThick;
  const crotchY = baseTopY + inseam;
  const pelvisTopY = crotchY + heavyPlateThick;
  const waistY = crotchY + 25;
  const shoulderY = waistY + shoulderToWaist;
  const neckPivotY = shoulderY + 18;

  const remainingAboveShoulder = Math.max(96, soldierHeight - shoulderY);
  const headHeight = Math.max(76, Math.round(remainingAboveShoulder * 0.52));
  const headTopY = shoulderY + 12 + headHeight;
  const hatTopY = Math.max(headTopY + 34, soldierHeight);
  const hatHeight = hatTopY - headTopY;

  // Z coordinate of pivot inside torso/neck clevis
  const pivotZ = -Math.min(18, Math.round(torsoDepth * 0.34));

  // Jaw radii from pivot
  const rRear = jawRearRadius;
  const rFront = jawRearRadius + jawLength;
  const rMid = jawRearRadius + jawLength * 0.5;

  // Angular stroke from midpoint travel (theta = 0 open, theta = deltaTheta closed)
  const deltaTheta = jawStrokeMid / rMid;
  const sinHalf = Math.sin(deltaTheta / 2);

  // Upper jaw teeth sit horizontally at Y = neckPivotY + upperJawOffsetY
  const upperJawOffsetY = 14;

  // Lower jaw tooth line at squeeze = 0 (open)
  const lowerRearOpenDy = upperJawOffsetY - gapRearOpen;
  const lowerFrontOpenDy = upperJawOffsetY - gapFrontOpen;
  const gapMidOpen = (gapFrontOpen + gapRearOpen) * 0.5;
  const lowerMidOpenDy = upperJawOffsetY - gapMidOpen;

  // Lower jaw tooth positions at squeeze = 1 (closed)
  const lowerRearClosed = rotateAroundPivot(rRear, lowerRearOpenDy, deltaTheta);
  const lowerFrontClosed = rotateAroundPivot(rFront, lowerFrontOpenDy, deltaTheta);
  const lowerMidClosed = rotateAroundPivot(rMid, lowerMidOpenDy, deltaTheta);

  const gapFrontClosed = upperJawOffsetY - lowerFrontClosed.dy;
  const gapMidClosed = upperJawOffsetY - lowerMidClosed.dy;
  const gapRearClosed = upperJawOffsetY - lowerRearClosed.dy;
  const minJawGap = Math.min(gapFrontClosed, gapRearClosed);

  // Mechanical advantage (midpoint + rear/front bounds)
  const maTheoretical = handleArmLength / rMid;
  const maRear = handleArmLength / rRear;
  const maFront = handleArmLength / rFront;
  const efficiency = Math.max(0.1, 1 - pivotLossPct / 100);
  const maEffective = maTheoretical * efficiency;

  // Required hand squeeze force for walnut
  const handForceN = walnutCrackForceN / maEffective;
  const handForceLbf = handForceN * N_TO_LBF;

  // Handle geometry: stationary palm grip sits cleanly behind torso back
  const handleBarWidth = 12;
  const torsoBackZ = -torsoDepth * 0.5;
  const palmGripFrontZ = Math.min(-28, torsoBackZ - 5);
  const palmGripCenterZ = palmGripFrontZ - handleBarWidth * 0.5;
  const palmGripBackZ = palmGripFrontZ - handleBarWidth;

  // Trigger bar when closed: outer-to-outer span = handleSpanClosed
  const triggerBackClosedZ = palmGripFrontZ - handleSpanClosed;
  const triggerCenterClosedZ = triggerBackClosedZ + handleBarWidth * 0.5;
  const triggerDzClosed = triggerCenterClosedZ - pivotZ;
  const triggerDyClosed = -Math.sqrt(Math.max(400, handleArmLength * handleArmLength - triggerDzClosed * triggerDzClosed));

  // Rotate back by -deltaTheta to get open trigger coordinates
  const triggerOpen = rotateAroundPivot(triggerDzClosed, triggerDyClosed, -deltaTheta);
  const triggerCenterOpenZ = pivotZ + triggerOpen.dz;
  const handleStroke = 2 * handleArmLength * sinHalf;
  const handleSpanOpen = handleSpanClosed + handleStroke;
  const handleGapBetweenBarsClosed = Math.max(0, handleSpanClosed - 2 * handleBarWidth);

  // Torso perimeter (rounded rectangle) vs 18-inch doll chest fit (<= 285 mm)
  const torsoCornerR = Math.min(10, torsoDepth * 0.25, torsoWidth * 0.2);
  const steelTorsoPerimeter =
    2 * (torsoWidth + torsoDepth) - (8 - 2 * Math.PI) * torsoCornerR;
  const effectiveTorsoPerimeter =
    steelTorsoPerimeter + (includeTunicOverlay ? 2 * overlayThick : 0);

  // Acrylic face vs chin overlay clearance at full squeeze
  // Face plate has a sculpted mustache bottom sitting 6 mm above pivot Y
  const faceBottomY = neckPivotY + 6;
  const chinTopOffsetFromTeeth = -2.5; // chin plate sits 2.5 mm below lower SS teeth
  const chinTopOpenDy = lowerFrontOpenDy + chinTopOffsetFromTeeth;
  const chinTopClosed = rotateAroundPivot(rFront + 2, chinTopOpenDy, deltaTheta);
  const chinTopClosedY = neckPivotY + chinTopClosed.dy;
  const chinToFaceClearanceClosed = faceBottomY - chinTopClosedY;

  // Cheek plate & clevis sandwich spacing (X axis)
  const spineHalfThick = heavyPlateThick * 0.5;
  const cheekInnerX = spineHalfThick + 0.3; // 0.3 mm slip washer / running clearance per side
  const cheekOuterX = cheekInnerX + cheekPlateThick;
  const jawOuterX = spineHalfThick + jawPlateThick;
  const dogboneRadius = Math.max(1.0, Number((plasmaKerf * 0.65).toFixed(2)));

  // Live validation checks ('ok' | 'warn' | 'fail')
  const checks = [];

  // 1. Mechanical Advantage
  let maStatus = 'ok';
  let maMsg = 'Target 4.0:1 - 5.0:1';
  if (maTheoretical < 3.5 || maTheoretical > 5.8) {
    maStatus = 'fail';
    maMsg = 'Out of range (keep 3.5 - 5.8)';
  } else if (maTheoretical < 4.0 || maTheoretical > 5.0) {
    maStatus = 'warn';
    maMsg = 'Outside sweet spot 4.0 - 5.0';
  }
  checks.push({
    id: 'ma',
    label: 'Mechanical Advantage',
    value: `${maTheoretical.toFixed(2)}:1`,
    sub: `Eff. ${maEffective.toFixed(2)}:1 (${pivotLossPct}% loss)`,
    status: maStatus,
    note: maMsg,
  });

  // 2. Walnut Hand Force
  let forceStatus = 'ok';
  let forceMsg = `Child-friendly for ${walnutCrackForceN} N nut`;
  if (handForceN > 90) {
    forceStatus = 'fail';
    forceMsg = 'Too high (> 90 N) for child grip';
  } else if (handForceN > 75) {
    forceStatus = 'warn';
    forceMsg = 'Firm grip (> 75 N); increase handle';
  }
  checks.push({
    id: 'force',
    label: 'Hand Squeeze Force',
    value: `${handForceN.toFixed(1)} N`,
    sub: `${handForceLbf.toFixed(1)} lbf @ ${walnutCrackForceN} N walnut`,
    status: forceStatus,
    note: forceMsg,
  });

  // 3. Handle Grip Span Open vs Closed
  let spanStatus = 'ok';
  let spanMsg = 'Fits child hand (35 - 95 mm)';
  if (handleSpanOpen > 95 || handleSpanClosed < 35) {
    spanStatus = 'fail';
    spanMsg =
      handleSpanOpen > 95
        ? `Open span ${handleSpanOpen.toFixed(1)} > 95 mm`
        : `Closed span ${handleSpanClosed.toFixed(1)} < 35 mm`;
  } else if (handleStroke > 55 || handleStroke < 35) {
    spanStatus = 'warn';
    spanMsg = `Stroke ${handleStroke.toFixed(1)} mm (ideal 35-55)`;
  }
  checks.push({
    id: 'span',
    label: 'Handle Grip Span',
    value: `${handleSpanOpen.toFixed(1)} -> ${handleSpanClosed.toFixed(1)} mm`,
    sub: `Stroke ${handleStroke.toFixed(1)} mm | Clear ${handleGapBetweenBarsClosed.toFixed(0)} mm`,
    status: spanStatus,
    note: spanMsg,
  });

  // 4. Jaw Gap & Child Safety Hard-Stop
  let jawStatus = 'ok';
  let jawMsg = `Hard-stop >= 10 mm (${minJawGap.toFixed(1)} mm)`;
  if (minJawGap < 10.0 || gapFrontOpen < 34 || gapRearOpen > 20) {
    jawStatus = 'fail';
    if (minJawGap < 10.0) {
      jawMsg = `Pinch risk! Min gap ${minJawGap.toFixed(1)} < 10 mm`;
    } else if (gapFrontOpen < 34) {
      jawMsg = 'Front gap < 34 mm (too narrow for walnuts)';
    } else {
      jawMsg = 'Rear gap > 20 mm (too wide for hazelnuts)';
    }
  } else if (minJawGap > 13.0 || jawStrokeMid < 9.0) {
    jawStatus = 'warn';
    jawMsg = minJawGap > 13.0 ? 'Closed rear gap > 13 mm (small nuts may slip)' : 'Stroke < 9 mm';
  }
  checks.push({
    id: 'jaw',
    label: 'Jaw Gap & Hard-Stop',
    value: `${gapFrontOpen.toFixed(1)}/${gapRearOpen.toFixed(1)} -> ${gapFrontClosed.toFixed(1)}/${gapRearClosed.toFixed(1)} mm`,
    sub: `Front/Rear Open -> Closed (Min ${minJawGap.toFixed(1)} mm)`,
    status: jawStatus,
    note: jawMsg,
  });

  // 5. 18-inch Doll Torso Fit
  let torsoStatus = 'ok';
  let torsoMsg = 'Fits 18" doll tunic (<= 285 mm)';
  if (effectiveTorsoPerimeter > 285) {
    torsoStatus = 'fail';
    torsoMsg = `Exceeds 285 mm doll chest (${effectiveTorsoPerimeter.toFixed(1)} mm)`;
  } else if (effectiveTorsoPerimeter > 270) {
    torsoStatus = 'warn';
    torsoMsg = 'Tight fit near 285 mm limit';
  }
  checks.push({
    id: 'torso',
    label: '18" Doll Chest Fit',
    value: `${effectiveTorsoPerimeter.toFixed(1)} mm`,
    sub: `Steel ${steelTorsoPerimeter.toFixed(1)} mm (limit 285 mm)`,
    status: torsoStatus,
    note: torsoMsg,
  });

  // 6. Chin vs Face Overlay Collision Check
  let overlayStatus = 'ok';
  let overlayMsg = 'No chin/face collision';
  if (chinToFaceClearanceClosed < 2.0) {
    overlayStatus = 'fail';
    overlayMsg = `Chin hits face (${chinToFaceClearanceClosed.toFixed(1)} mm)`;
  } else if (chinToFaceClearanceClosed < 5.0) {
    overlayStatus = 'warn';
    overlayMsg = 'Tight chin clearance (< 5 mm)';
  }
  checks.push({
    id: 'overlay',
    label: 'Chin/Face Clearance',
    value: `${chinToFaceClearanceClosed.toFixed(1)} mm`,
    sub: `At 100% squeeze | Bushing ${bushingOd}/${pivotPinDia} mm`,
    status: overlayStatus,
    note: overlayMsg,
  });

  return {
    layout: {
      baseTopY,
      crotchY,
      pelvisTopY,
      waistY,
      shoulderY,
      neckPivotY,
      headHeight,
      headTopY,
      hatHeight,
      hatTopY,
      pivotZ,
      spineHalfThick,
      cheekInnerX,
      cheekOuterX,
      jawOuterX,
      torsoCornerR,
      dogboneRadius,
      slotClearance,
      handleBarWidth,
      palmGripFrontZ,
      palmGripCenterZ,
      palmGripBackZ,
      triggerCenterClosedZ,
      triggerDzClosed,
      triggerDyClosed,
      triggerCenterOpenZ,
      triggerOpenDz: triggerOpen.dz,
      triggerOpenDy: triggerOpen.dy,
      upperJawOffsetY,
      lowerRearOpenDy,
      lowerFrontOpenDy,
      faceBottomY,
      chinTopOpenDy,
    },
    mechanics: {
      rRear,
      rMid,
      rFront,
      deltaTheta,
      deltaThetaDeg: (deltaTheta * 180) / Math.PI,
      gapFrontOpen,
      gapMidOpen,
      gapRearOpen,
      gapFrontClosed,
      gapMidClosed,
      gapRearClosed,
      minJawGap,
      maTheoretical,
      maRear,
      maFront,
      maEffective,
      handForceN,
      handForceLbf,
      handleStroke,
      handleSpanClosed,
      handleSpanOpen,
      handleGapBetweenBarsClosed,
      steelTorsoPerimeter,
      effectiveTorsoPerimeter,
      chinToFaceClearanceClosed,
    },
    checks,
  };
}

/**
 * Evaluate live jaw & handle state at any squeeze fraction t in [0, 1].
 */
export function evaluateSqueezeState(kin, squeezeFraction) {
  const t = Math.min(1, Math.max(0, squeezeFraction));
  const theta = t * kin.mechanics.deltaTheta;
  const { rRear, rMid, rFront, gapFrontOpen, gapMidOpen, gapRearOpen, handleSpanClosed, handleStroke } =
    kin.mechanics;
  const { upperJawOffsetY, lowerRearOpenDy, lowerFrontOpenDy, triggerOpenDz, triggerOpenDy, pivotZ, neckPivotY } =
    kin.layout;

  const rearPt = rotateAroundPivot(rRear, lowerRearOpenDy, theta);
  const frontPt = rotateAroundPivot(rFront, lowerFrontOpenDy, theta);
  const trigPt = rotateAroundPivot(triggerOpenDz, triggerOpenDy, theta);

  return {
    t,
    theta,
    gapFront: upperJawOffsetY - frontPt.dy,
    gapRear: upperJawOffsetY - rearPt.dy,
    gapMid:
      ((upperJawOffsetY - frontPt.dy) + (upperJawOffsetY - rearPt.dy)) * 0.5,
    handleSpan: handleSpanClosed + (1 - t) * handleStroke,
    triggerWorldZ: pivotZ + trigPt.dz,
    triggerWorldY: neckPivotY + trigPt.dy,
    jawOpenPct: (1 - t) * 100,
    // Keep reference to nominal open values
    gapFrontOpen,
    gapMidOpen,
    gapRearOpen,
    rMid,
  };
}
