# Detection Algorithm (Exact Node Evaluation)

This file documents the exact rule-based algorithm used in `src/utils/activityClassifier.ts` to detect activity labels from MediaPipe pose landmarks.

## 1) Landmark nodes used

The classifier reads these MediaPipe Pose node indices:

- `0` = nose
- `11` = left shoulder
- `12` = right shoulder
- `13` = left elbow
- `14` = right elbow
- `15` = left wrist
- `16` = right wrist
- `23` = left hip
- `24` = right hip
- `25` = left knee
- `26` = right knee
- `27` = left ankle
- `28` = right ankle

## 2) Derived midpoints and distances

Computed values:

- `shoulderMidY = (leftShoulder.y + rightShoulder.y) / 2`
- `hipMidY = (leftHip.y + rightHip.y) / 2`
- `kneeMidY = (leftKnee.y + rightKnee.y) / 2`
- `ankleMidY = (leftAnkle.y + rightAnkle.y) / 2`

- `torsoHeight = abs(hipMidY - shoulderMidY)`
- `bodyTilt = abs(nose.y - hipMidY)`
- `shoulderWidth = abs(leftShoulder.x - rightShoulder.x)`
- `hipWidth = abs(leftHip.x - rightHip.x)`

- `hipToKneeDistance = abs(kneeMidY - hipMidY)`
- `kneeToAnkleDistance = abs(ankleMidY - kneeMidY)`
- `torsoToKneeDistance = abs(kneeMidY - shoulderMidY)`
- `ankleHeightDiff = abs(leftAnkle.y - rightAnkle.y)`
- `ankleWidth = abs(leftAnkle.x - rightAnkle.x)`
- `ankleVisibility = ((leftAnkle.visibility ?? 1) + (rightAnkle.visibility ?? 1)) / 2`

## 3) Angle calculations

Angles are computed with:

- `calculateAngle(a, b, c)` using `atan2` difference, converted to degrees, normalized to `[0,180]`.

Used angles:

- `leftKneeAngle = angle(leftHip, leftKnee, leftAnkle)`
- `rightKneeAngle = angle(rightHip, rightKnee, rightAnkle)`
- `avgKneeAngle = (leftKneeAngle + rightKneeAngle) / 2`
- `kneeAngleDiff = abs(leftKneeAngle - rightKneeAngle)`

- `leftHipAngle = angle(leftShoulder, leftHip, leftKnee)`
- `rightHipAngle = angle(rightShoulder, rightHip, rightKnee)`
- `avgHipAngle = (leftHipAngle + rightHipAngle) / 2`

- `leftArmAngle = angle(leftShoulder, leftElbow, leftWrist)`
- `rightArmAngle = angle(rightShoulder, rightElbow, rightWrist)`

## 4) Helper booleans

- `armsRaised = leftWrist.y < leftShoulder.y && rightWrist.y < rightShoulder.y`
- `bodyHorizontal = shoulderWidth > torsoHeight * 1.5 || hipWidth > torsoHeight * 1.5`
- `lowPosture = shoulderMidY > 0.65 && hipMidY > 0.7`
- `collapsedKnees = avgKneeAngle < 125`

Sitting feature flags:

- `kneesBent = avgKneeAngle >= 75 && avgKneeAngle <= 145`
- `hipsFolded = avgHipAngle >= 55 && avgHipAngle <= 135`
- `hipsLowerThanStanding = hipMidY > shoulderMidY + torsoHeight * 0.38`
- `kneesBelowHips = kneeMidY > hipMidY + torsoHeight * 0.2`
- `lowerLegNotExtended = kneeToAnkleDistance < torsoHeight * 1.35`
- `noLargeStride = abs(leftAnkle.y - rightAnkle.y) < torsoHeight * 0.95`
- `compactBody = hipToKneeDistance < torsoToKneeDistance * 0.65`
- `seatedCompactPosture = kneesBent && hipsLowerThanStanding && kneeMidY > hipMidY && hipToKneeDistance < torsoHeight * 1.08 && abs(leftKnee.y - rightKnee.y) < torsoHeight * 0.75`
- `seatedWithoutAnkles = anklesLikelyMissing(ankleVisibility, kneeToAnkleDistance, torsoHeight) && kneesBent && hipsFolded && hipsLowerThanStanding && kneesBelowHips && compactBody`
- `likelySitting = seatedCompactPosture || seatedWithoutAnkles || (kneesBent && hipsFolded && hipsLowerThanStanding && kneesBelowHips && lowerLegNotExtended && noLargeStride && compactBody)`

Standing guard flags:

- `uprightTorso = bodyTilt < torsoHeight * 0.72`
- `legsMostlyExtended = avgKneeAngle > 150`
- `hipsNotDropped = hipMidY <= shoulderMidY + torsoHeight * 0.34`

Walking gate:

- `anklesReliable = ankleVisibility > 0.45`
- `hasStrideAsymmetry = kneeAngleDiff > 15 || ankleHeightDiff > torsoHeight * 0.22 || ankleWidth > shoulderWidth * 0.85`
- `kneesNotDeeplyFolded = avgKneeAngle > 110`

## 5) Exact evaluation order (decision tree)

The classifier evaluates conditions in this exact order:

1. **Input guard**
   - If `landmarks.length < 33` -> `Unknown`

2. **Fall detection**
   - If `bodyHorizontal && lowPosture && collapsedKnees` -> `Fall Detected`

3. **Standing guard (early)**
   - If `uprightTorso && legsMostlyExtended && hipsNotDropped`:
     - If `armsRaised` -> `Standing (Arms Raised)`
     - Else -> `Standing`

4. **Sitting**
   - If `likelySitting` -> `Sitting`

5. **Bending**
   - If `bodyTilt > torsoHeight * 0.8 && nose.y > hipMidY` -> `Bending`

6. **Standing / waving block (high knee angle)**
   - If `avgKneeAngle > 160`:
     - If `armsRaised` -> `Standing (Arms Raised)`
     - Else if `wristMovement > 0.3 || (leftArmAngle < 90 && rightArmAngle < 90)` -> `Waving`
     - Else -> `Standing`

7. **Walking block (mid knee angle)**
   - If `avgKneeAngle > 90 && avgKneeAngle < 160`:
     - If `anklesReliable && hasStrideAsymmetry && kneesNotDeeplyFolded && !likelySitting` -> `Walking`
     - Else -> `Standing`

8. **Squatting**
   - If `avgKneeAngle < 90` -> `Squatting`

9. **Default**
   - Return `Standing`

## 6) Helper function behavior

`anklesLikelyMissing(ankleVisibility, kneeToAnkleDistance, torsoHeight)` returns `true` when:

- `ankleVisibility < 0.45`, or
- `kneeToAnkleDistance > torsoHeight * 2.1`

This enables sitting detection even when ankles are off-frame or unreliable.

## 7) Practical note for evaluation

For best manual evaluation/debugging, inspect these first:

- `avgKneeAngle`, `avgHipAngle`
- `hipMidY`, `kneeMidY`, `shoulderMidY`
- `ankleVisibility`
- `likelySitting`
- `hasStrideAsymmetry`

These values explain nearly all standing/sitting/walking disagreements.
