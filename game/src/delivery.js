// Aiming, curl selection, charged weight meter and shot construction.
// Keeps the interface between human input, AI plans and the physics world small.
import { SHEET, WEIGHT, clamp, zoneAt } from './config.js';
import { buildCallMenu, callFromMenu } from './calls.js';
import { buildShotPreview, speedForMeter, splitTimeForMeter, formatSplitTime } from './physics.js';
import { hashStep, unitNoise } from './rng.js';

export function createDeliveryState() {
  return {
    phase: 'idle',
    team: 'red',
    isAI: false,
    callMenu: null,
    selectedCallId: 'draw',
    call: null,
    target: { x: SHEET.houseCx, y: SHEET.houseCy },
    curlSign: 1,
    meter: WEIGHT.min,
    meterDir: 1,
    charging: false,
    slideProgress: 0,
    preview: null,
    previewWeight: WEIGHT.drawMeter,
    ghost: null,
    shot: null,
    launchWeight: null,
    plan: null,
    aiPlan: null,
    aiPhase: 'idle',
    aiTimer: 0,
    message: '',
  };
}

function clampTarget(target) {
  return {
    x: clamp(target.x, 640, 1160),
    y: clamp(target.y, 186, 682),
  };
}

export function previewWeightFor(delivery) {
  if (delivery.charging) return delivery.meter;
  if (delivery.phase === 'sliding' || delivery.launchWeight !== null) return delivery.launchWeight;
  if (delivery.call) return delivery.call.weightMeter;
  return WEIGHT.drawMeter;
}

export function prepareDelivery(delivery, options) {
  const {
    team, isAI = false, stones, match = null, challenge = null,
    preferredCallId = null, preferredTarget = null, forcedCall = null,
  } = options;
  const menu = buildCallMenu({ stones, team, match });
  let call = forcedCall ? { ...forcedCall, target: { ...forcedCall.target } } : callFromMenu(menu, preferredCallId || menu.suggestedId);
  if (challenge && challenge.startCall && !preferredCallId && !forcedCall) {
    call = callFromMenu(menu, challenge.startCall);
  }
  let target = call.target;
  if (challenge && challenge.startTarget && !preferredTarget && !forcedCall) target = challenge.startTarget;
  if (preferredTarget) target = preferredTarget;
  call = { ...call, target: clampTarget(target), suggested: call.suggested || Boolean(challenge) };
  delivery.phase = 'aiming';
  delivery.team = team;
  delivery.isAI = isAI;
  delivery.callMenu = menu;
  delivery.selectedCallId = call.id;
  delivery.call = call;
  delivery.target = clampTarget(target);
  delivery.curlSign = delivery.curlSign === -1 ? -1 : 1;
  delivery.meter = WEIGHT.min;
  delivery.meterDir = 1;
  delivery.charging = false;
  delivery.slideProgress = 0;
  delivery.preview = null;
  delivery.ghost = null;
  delivery.shot = null;
  delivery.launchWeight = null;
  delivery.plan = null;
  delivery.aiPlan = null;
  delivery.aiPhase = 'idle';
  delivery.aiTimer = 0;
  delivery.message = '';
  computePreview(delivery, stones, options.seed || 1, options.shotNumber || 0);
  return call;
}

export function selectCall(delivery, callId, stones, seed = 1, shotNumber = 0, overrideTarget = null) {
  if (!delivery.callMenu) return null;
  const base = callFromMenu(delivery.callMenu, callId);
  const target = overrideTarget ? clampTarget(overrideTarget) : clampTarget(base.target);
  delivery.call = { ...base, target };
  delivery.selectedCallId = base.id;
  delivery.target = target;
  delivery.meter = WEIGHT.min;
  delivery.meterDir = 1;
  delivery.charging = false;
  delivery.slideProgress = 0;
  computePreview(delivery, stones, seed, shotNumber);
  return delivery.call;
}

export function setCurl(delivery, sign, stones, seed = 1, shotNumber = 0) {
  delivery.curlSign = sign >= 0 ? 1 : -1;
  computePreview(delivery, stones, seed, shotNumber);
  return delivery.curlSign;
}

export function flipCurl(delivery, stones, seed = 1, shotNumber = 0) {
  return setCurl(delivery, delivery.curlSign * -1, stones, seed, shotNumber);
}

export function setTarget(delivery, target, stones = null, seed = 1, shotNumber = 0) {
  delivery.target = clampTarget(target);
  if (stones && delivery.phase === 'aiming') computePreview(delivery, stones, seed, shotNumber);
  return delivery.target;
}

export function computePreview(delivery, stones, seed = 1, shotNumber = 0) {
  if (!delivery.call) return null;
  const weight = previewWeightFor(delivery);
  const shot = {
    team: delivery.team,
    target: delivery.target,
    weight,
    curlSign: delivery.curlSign,
    sweep: 0,
    mode: delivery.call.contact ? 'hit' : 'rest',
  };
  const preview = buildShotPreview(stones, shot);
  // The ghost is intentionally approximate: small deterministic jitter keeps
  // it a read of the ice rather than a guaranteed result.
  const salt = (seed >>> 0) ^ Math.imul(shotNumber + 1, 0x45d9f3b);
  const jx = unitNoise(salt, 11) * 10;
  const jy = unitNoise(salt, 23) * 10;
  const ghost = {
    x: preview.rest.x + jx,
    y: preview.rest.y + jy,
    realX: preview.rest.x,
    realY: preview.rest.y,
    label: 'EST.',
  };
  delivery.preview = preview;
  delivery.previewWeight = weight;
  delivery.ghost = ghost;
  return preview;
}

export function beginCharge(delivery) {
  if (delivery.phase !== 'aiming' || delivery.charging) return false;
  delivery.charging = true;
  delivery.meter = WEIGHT.min;
  delivery.meterDir = 1;
  delivery.slideProgress = 0;
  return true;
}

export function updateCharge(delivery, dt) {
  if (!delivery.charging) return delivery.meter;
  const rate = WEIGHT.chargeRate;
  delivery.meter += delivery.meterDir * rate * dt;
  if (delivery.meter >= WEIGHT.max) {
    delivery.meter = WEIGHT.max;
    delivery.meterDir = -1;
  } else if (delivery.meter <= WEIGHT.bounceFloor) {
    delivery.meter = WEIGHT.bounceFloor;
    delivery.meterDir = 1;
  }
  delivery.slideProgress = Math.min(1, delivery.slideProgress + dt * 2.4);
  return delivery.meter;
}

export function cancelCharge(delivery) {
  if (!delivery.charging) return false;
  delivery.charging = false;
  delivery.meter = WEIGHT.min;
  delivery.meterDir = 1;
  delivery.slideProgress = 0;
  return true;
}

export function releaseShot(delivery, options = {}) {
  if (!delivery.call || !delivery.charging) return null;
  const weight = clamp(delivery.meter, WEIGHT.min, WEIGHT.max);
  const call = delivery.call;
  const plannedSweep = clamp(options.plannedSweep || 0, 0, 1);
  const shot = {
    team: delivery.team,
    callId: call.id,
    call: { ...call, target: { ...call.target } },
    callTarget: { ...call.target },
    label: call.label,
    target: { ...(options.target || delivery.target) },
    weight,
    curlSign: delivery.curlSign,
    sweep: plannedSweep,
    mode: call.contact ? 'hit' : 'rest',
    contact: Boolean(call.contact),
    targetStoneId: call.targetStoneId || null,
    rollTarget: call.rollTarget ? { ...call.rollTarget } : null,
    isAI: Boolean(delivery.isAI),
    throwNumber: options.shotNumber || 0,
  };
  delivery.shot = shot;
  delivery.launchWeight = weight;
  delivery.charging = false;
  delivery.phase = 'sliding';
  delivery.slideProgress = 1;
  delivery.aiPhase = 'sweeping';
  return shot;
}

export function releaseAIShot(delivery, plan) {
  const call = plan.visualCall || plan.call;
  const shot = {
    team: delivery.team,
    callId: call.id,
    call: { ...plan.call, target: { ...plan.call.target } },
    callTarget: { ...plan.call.target },
    label: plan.call.label,
    target: { ...plan.target },
    weight: plan.weight,
    curlSign: plan.curlSign,
    sweep: clamp(plan.sweep || 0, 0, 1),
    mode: plan.mode,
    contact: Boolean(plan.call.contact),
    targetStoneId: plan.call.targetStoneId || null,
    rollTarget: plan.call.rollTarget ? { ...plan.call.rollTarget } : null,
    isAI: true,
    throwNumber: 0,
  };
  delivery.shot = shot;
  delivery.launchWeight = plan.weight;
  delivery.charging = false;
  delivery.phase = 'sliding';
  delivery.call = plan.call;
  delivery.selectedCallId = plan.call.id;
  delivery.target = { ...plan.target };
  delivery.aiPhase = 'sweeping';
  return shot;
}

export function resetDeliveryToIdle(delivery) {
  delivery.phase = 'idle';
  delivery.charging = false;
  delivery.meter = WEIGHT.min;
  delivery.meterDir = 1;
  delivery.slideProgress = 0;
  delivery.preview = null;
  delivery.ghost = null;
  delivery.shot = null;
  delivery.launchWeight = null;
}

export function deliveryWeightInfo(delivery) {
  const meter = delivery.launchWeight !== null && delivery.phase === 'sliding'
    ? delivery.launchWeight
    : (delivery.charging ? delivery.meter : (delivery.call ? delivery.call.weightMeter : WEIGHT.min));
  const z = zoneAt(meter);
  return {
    meter,
    zone: z,
    split: splitTimeForMeter(meter),
    splitText: formatSplitTime(meter),
    speed: speedForMeter(meter),
    isHint: !delivery.charging && delivery.phase === 'aiming',
  };
}

export function setMeterForShotMode(delivery, meter) {
  delivery.meter = clamp(meter, WEIGHT.min, WEIGHT.max);
  delivery.launchWeight = delivery.meter;
  delivery.charging = false;
  delivery.meterDir = 1;
  const z = zoneAt(delivery.meter);
  if (delivery.call) {
    delivery.call = { ...delivery.call, weightMeter: delivery.meter, weightZone: z.id, weightZoneLabel: z.label };
  }
  return delivery.meter;
}
