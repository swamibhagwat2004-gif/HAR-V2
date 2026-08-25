interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export function classifyActivity(landmarks: Landmark[]): string {
  if (landmarks.length < 33) return 'Unknown';

  const leftShoulder = landmarks[11];
  const rightShoulder = landmarks[12];
  const leftHip = landmarks[23];
  const rightHip = landmarks[24];
  const leftKnee = landmarks[25];
  const rightKnee = landmarks[26];
  const leftAnkle = landmarks[27];
  const rightAnkle = landmarks[28];
  const leftWrist = landmarks[15];
  const rightWrist = landmarks[16];
  const leftElbow = landmarks[13];
  const rightElbow = landmarks[14];
  const nose = landmarks[0];

  const shoulderMidY = (leftShoulder.y + rightShoulder.y) / 2;
  const hipMidY = (leftHip.y + rightHip.y) / 2;
  const kneeMidY = (leftKnee.y + rightKnee.y) / 2;
  const ankleMidY = (leftAnkle.y + rightAnkle.y) / 2;

  const torsoHeight = Math.abs(hipMidY - shoulderMidY);
  const bodyTilt = Math.abs(nose.y - hipMidY);
  const shoulderWidth = Math.abs(leftShoulder.x - rightShoulder.x);
  const hipWidth = Math.abs(leftHip.x - rightHip.x);

  const leftKneeAngle = calculateAngle(leftHip, leftKnee, leftAnkle);
  const rightKneeAngle = calculateAngle(rightHip, rightKnee, rightAnkle);
  const avgKneeAngle = (leftKneeAngle + rightKneeAngle) / 2;
  const kneeAngleDiff = Math.abs(leftKneeAngle - rightKneeAngle);
  const leftHipAngle = calculateAngle(leftShoulder, leftHip, leftKnee);
  const rightHipAngle = calculateAngle(rightShoulder, rightHip, rightKnee);
  const avgHipAngle = (leftHipAngle + rightHipAngle) / 2;

  const leftArmAngle = calculateAngle(leftShoulder, leftElbow, leftWrist);
  const rightArmAngle = calculateAngle(rightShoulder, rightElbow, rightWrist);

  const armsRaised = leftWrist.y < leftShoulder.y && rightWrist.y < rightShoulder.y;
  const hipToKneeDistance = Math.abs(kneeMidY - hipMidY);
  const kneeToAnkleDistance = Math.abs(ankleMidY - kneeMidY);
  const torsoToKneeDistance = Math.abs(kneeMidY - shoulderMidY);
  const ankleHeightDiff = Math.abs(leftAnkle.y - rightAnkle.y);
  const ankleWidth = Math.abs(leftAnkle.x - rightAnkle.x);
  const ankleVisibility =
    ((leftAnkle.visibility ?? 1) + (rightAnkle.visibility ?? 1)) / 2;

  const bodyHorizontal = shoulderWidth > torsoHeight * 1.5 || hipWidth > torsoHeight * 1.5;
  const lowPosture = shoulderMidY > 0.65 && hipMidY > 0.7;
  const collapsedKnees = avgKneeAngle < 125;
  if (bodyHorizontal && lowPosture && collapsedKnees) {
    return 'Fall Detected';
  }

  // Sitting posture: bent knees, folded hips, hips lowered, and no strong walking stride.
  const kneesBent = avgKneeAngle >= 75 && avgKneeAngle <= 145;
  const hipsFolded = avgHipAngle >= 55 && avgHipAngle <= 135;
  const hipsLowerThanStanding = hipMidY > shoulderMidY + torsoHeight * 0.38;
  const kneesBelowHips = kneeMidY > hipMidY + torsoHeight * 0.2;
  const lowerLegNotExtended = kneeToAnkleDistance < torsoHeight * 1.35;
  const noLargeStride = Math.abs(leftAnkle.y - rightAnkle.y) < torsoHeight * 0.95;
  const compactBody = hipToKneeDistance < torsoToKneeDistance * 0.65;
  // Frontal seated posture fallback: allows seated detection when angle estimates are noisy.
  const seatedCompactPosture =
    kneesBent &&
    hipsLowerThanStanding &&
    kneeMidY > hipMidY &&
    hipToKneeDistance < torsoHeight * 1.08 &&
    Math.abs(leftKnee.y - rightKnee.y) < torsoHeight * 0.75;
  // When ankles are poorly visible (cropped/off-frame), rely on hip+knee geometry.
  const seatedWithoutAnkles =
    anklesLikelyMissing(ankleVisibility, kneeToAnkleDistance, torsoHeight) &&
    kneesBent &&
    hipsFolded &&
    hipsLowerThanStanding &&
    kneesBelowHips &&
    compactBody;
  const likelySitting =
    seatedCompactPosture ||
    seatedWithoutAnkles ||
    (
      kneesBent &&
      hipsFolded &&
      hipsLowerThanStanding &&
      kneesBelowHips &&
      lowerLegNotExtended &&
      noLargeStride &&
      compactBody
    );

  // Standing guard: upright torso with relatively extended knees should not be forced into sitting.
  const uprightTorso = bodyTilt < torsoHeight * 0.72;
  const legsMostlyExtended = avgKneeAngle > 150;
  const hipsNotDropped = hipMidY <= shoulderMidY + torsoHeight * 0.34;
  if (uprightTorso && legsMostlyExtended && hipsNotDropped) {
    if (armsRaised) {
      return 'Standing (Arms Raised)';
    }
    return 'Standing';
  }

  if (likelySitting) {
    return 'Sitting';
  }

  if (bodyTilt > torsoHeight * 0.8 && nose.y > hipMidY) {
    return 'Bending';
  }

  if (avgKneeAngle > 160) {
    if (armsRaised) {
      return 'Standing (Arms Raised)';
    }

    const wristMovement = Math.abs(leftWrist.y - rightWrist.y);
    if (wristMovement > 0.3 || (leftArmAngle < 90 && rightArmAngle < 90)) {
      return 'Waving';
    }

    return 'Standing';
  }

  if (avgKneeAngle > 90 && avgKneeAngle < 160) {
    // Walking should show asymmetry/stride; seated poses often meet generic bend thresholds.
    const anklesReliable = ankleVisibility > 0.45;
    const hasStrideAsymmetry =
      kneeAngleDiff > 15 ||
      ankleHeightDiff > torsoHeight * 0.22 ||
      ankleWidth > shoulderWidth * 0.85;

    const kneesNotDeeplyFolded = avgKneeAngle > 110;
    if (anklesReliable && hasStrideAsymmetry && kneesNotDeeplyFolded && !likelySitting) {
      return 'Walking';
    }
    return 'Standing';
  }

  if (avgKneeAngle < 90) {
    return 'Squatting';
  }

  return 'Standing';
}

function calculateAngle(a: Landmark, b: Landmark, c: Landmark): number {
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs(radians * 180.0 / Math.PI);

  if (angle > 180.0) {
    angle = 360 - angle;
  }

  return angle;
}

function anklesLikelyMissing(
  ankleVisibility: number,
  kneeToAnkleDistance: number,
  torsoHeight: number
): boolean {
  // If ankles are low-confidence or geometrically inconsistent, treat lower leg as unreliable.
  return ankleVisibility < 0.45 || kneeToAnkleDistance > torsoHeight * 2.1;
}
