/**
 * One computed sentence per primary calculator. The human page and the
 * crawler HTML both render `sentence`, so the published claim is the
 * function output rather than a second hand-typed number.
 */
import { EARTH_J2, j2RaanRate } from './physics/j2'
import {
  EARTH_MU,
  EARTH_RADIUS,
  applyMetabolism,
  biellipticTransfer,
  cabinFromMasses,
  cabinMassesFromComposition,
  circularOrbitVelocity,
  coplanarRadii,
  getBody,
  hohmannTransfer,
  lambertSolve,
  launchAzimuth,
  linkBudget,
  parseTle,
  planeChangeDeltaV,
  propagateEci,
  rocketDeltaV,
  SAMPLE_ISS_TLE,
  toSi,
  visViva,
} from './physics'
import { DEFAULT_LAUNCH_SITE } from './physics/sites'
import { vnorm } from './physics/vector'

/** dateModified on the tool documents that publish one of these sentences. */
export const WORKED_EXAMPLE_DATE = '2026-12-14'

export type WorkedExample = {
  toolId: string
  sentence: string
}

/** Stable decimal for a published quantity. The tests parse this text. */
export function formatWorkedQuantity(value: number): string {
  if (!Number.isFinite(value)) throw new Error('worked example quantity is not finite')
  const abs = Math.abs(value)
  if (abs !== 0 && (abs < 1e-2 || abs >= 1e7)) return value.toExponential(6)
  return value.toFixed(2)
}

/**
 * TLE epoch year is columns 19–20 and the day-of-year is columns 21–32.
 * The SGP4 page leaves the time blank, which means now, so the example
 * propagates the sample TLE at this epoch and names that instant.
 */
function tleEpoch(line1: string): Date {
  const yearTwoDigits = Number(line1.slice(18, 20))
  const dayOfYear = Number(line1.slice(20, 32))
  const year = yearTwoDigits < 57 ? 2000 + yearTwoDigits : 1900 + yearTwoDigits
  return new Date(Date.UTC(year, 0, 1) + (dayOfYear - 1) * 86_400_000)
}

function requireFinite(toolId: string, value: number): number {
  if (!Number.isFinite(value)) throw new Error(`${toolId} worked example is not finite`)
  return value
}

function buildWorkedExamples(): WorkedExample[] {
  const earth = getBody('earth')
  const mu = earth.mu
  const radius = earth.radius
  const q = formatWorkedQuantity

  const hohmann = hohmannTransfer(mu, 6_578_137, 42_164_137)
  const hohmannDv = requireFinite('hohmann', hohmann.dvTotal)

  const lambertGeom = coplanarRadii(toSi(6778, 'km'), toSi(42164, 'km'), toSi(90, 'deg'))
  const lambert = lambertSolve(mu, lambertGeom.r1, lambertGeom.r2, 20_000, true)
  if (!lambert) throw new Error('lambert worked example did not converge')
  const lambertSpeed = requireFinite('lambert', vnorm(lambert.v1))

  const rocketDv = requireFinite('rocket-equation', rocketDeltaV(330, 500_000, 100_000))
  const visVivaSpeed = requireFinite(
    'vis-viva',
    visViva(mu, toSi(6778, 'km'), toSi(6778, 'km')),
  )

  const tleLines = SAMPLE_ISS_TLE.split('\n')
  const tleLine1 = tleLines[1]
  if (!tleLine1) throw new Error('sample ISS TLE has no line 1')
  const epoch = tleEpoch(tleLine1)
  const parsed = parseTle(SAMPLE_ISS_TLE)
  if (!parsed.ok) throw new Error('sample ISS TLE did not parse')
  const sgp4State = propagateEci(parsed.satrec, epoch)
  if (!sgp4State) throw new Error('sgp4 worked example did not propagate')
  const sgp4Radius = requireFinite('sgp4', vnorm(sgp4State.r))

  const circularSpeed = requireFinite(
    'circular-orbit',
    circularOrbitVelocity(mu, radius + toSi(400, 'km')),
  )

  const azimuth = launchAzimuth(toSi(DEFAULT_LAUNCH_SITE.latDeg, 'deg'), toSi(51.6, 'deg'))
  if (!azimuth) throw new Error('launch azimuth worked example is outside the domain')
  const azimuthDeg = requireFinite('launch-azimuth', azimuth.azimuthDeg)

  const r1 = radius + toSi(2_000, 'km')
  const r2 = radius + toSi(35_786, 'km')
  const rb = radius + toSi(120_000, 'km')
  const bielliptic = biellipticTransfer(mu, r1, r2, rb)
  const biellipticDv = requireFinite('bielliptic', bielliptic.dvTotal)

  const planeSpeed = circularOrbitVelocity(mu, radius + toSi(400, 'km'))
  const planeDv = requireFinite(
    'plane-change',
    planeChangeDeltaV(planeSpeed, toSi(28.5, 'deg')),
  )

  const link = linkBudget({
    ptW: toSi(10, 'W'),
    gtDbi: 30,
    grDbi: 30,
    freqHz: toSi(12, 'GHz'),
    rangeM: toSi(1000, 'km'),
    otherLossDb: 2,
    tSysK: toSi(290, 'K'),
    requiredCn0DbHz: 50,
  })
  if (!link || link.marginDb == null) throw new Error('link budget worked example has no margin')
  const linkMargin = requireFinite('link-budget', link.marginDb)

  const cabinV = toSi(10, 'm3')
  const cabinT = toSi(22, 'C')
  const cabinP = toSi(101.325, 'kPa')
  const cabinCo2 = toSi(2, 'mmHg')
  const cabinHours = toSi(8, 'h')
  const masses0 = cabinMassesFromComposition(cabinV, cabinT, cabinP, 0.21, cabinCo2, 0.4)
  const metabolized = masses0
    ? applyMetabolism(cabinV, cabinT, masses0, 'nominal', cabinHours, 3)
    : null
  const cabin = metabolized ? cabinFromMasses(cabinV, cabinT, metabolized.masses) : null
  if (!cabin) throw new Error('cabin atmosphere worked example has no state')
  const cabinOxygen = requireFinite('cabin-atmosphere', cabin.ppO2Pa)

  const j2A = toSi(6778.137, 'km')
  const j2I = toSi(51.6, 'deg')
  const j2Rate = j2RaanRate(mu, j2A, 0.001, j2I, EARTH_J2, radius)
  if (j2Rate == null) throw new Error('j2 drift worked example has no rate')
  const j2Raan = requireFinite('j2-drift', j2Rate)

  return [
    {
      toolId: 'hohmann',
      sentence: `With Earth mu = ${EARTH_MU} m^3/s^2, r1 = 6578137 m, and r2 = 42164137 m, the Hohmann transfer total delta-v is ${q(hohmannDv)} m/s.`,
    },
    {
      toolId: 'lambert',
      sentence: `With Earth mu = ${EARTH_MU} m^3/s^2, r1 = 6778 km, r2 = 42164 km, a transfer angle of 90 deg, a time of flight of 20000 s, and the short way, the Lambert departure speed is ${q(lambertSpeed)} m/s.`,
    },
    {
      toolId: 'rocket-equation',
      sentence: `With Isp = 330 s, initial mass 500000 kg, final mass 100000 kg, and g0 = 9.80665 m/s^2, the rocket equation delta-v is ${q(rocketDv)} m/s.`,
    },
    {
      toolId: 'vis-viva',
      sentence: `With Earth mu = ${EARTH_MU} m^3/s^2, orbital radius 6778 km, and semi-major axis 6778 km, the vis-viva speed is ${q(visVivaSpeed)} m/s.`,
    },
    {
      toolId: 'sgp4',
      sentence: `With the page default sample ISS (ZARYA) TLE propagated at its epoch ${epoch.toISOString()} (the page time field is blank and means now, so this example uses the TLE epoch), the SGP4 geocentric radius is ${q(sgp4Radius)} m.`,
    },
    {
      toolId: 'circular-orbit',
      sentence: `With Earth mu = ${EARTH_MU} m^3/s^2, Earth radius ${EARTH_RADIUS} m, and altitude 400 km, the circular orbit speed is ${q(circularSpeed)} m/s.`,
    },
    {
      toolId: 'launch-azimuth',
      sentence: `With launch latitude ${DEFAULT_LAUNCH_SITE.latDeg} deg at ${DEFAULT_LAUNCH_SITE.label}, inclination 51.6 deg, and pad height ${DEFAULT_LAUNCH_SITE.heightM} m, the launch azimuth from north is ${q(azimuthDeg)} deg.`,
    },
    {
      toolId: 'bielliptic',
      sentence: `With Earth mu = ${EARTH_MU} m^3/s^2, Earth radius ${EARTH_RADIUS} m, altitudes 2000 km and 35786 km, and intermediate altitude 120000 km, the bielliptic transfer total delta-v is ${q(biellipticDv)} m/s.`,
    },
    {
      toolId: 'plane-change',
      sentence: `With Earth mu = ${EARTH_MU} m^3/s^2, Earth radius ${EARTH_RADIUS} m, altitude 400 km, and an inclination change of 28.5 deg, the plane-change delta-v is ${q(planeDv)} m/s.`,
    },
    {
      toolId: 'link-budget',
      sentence: `With transmit power 10 W, transmit gain 30 dBi, receive gain 30 dBi, frequency 12 GHz, range 1000 km, other losses 2 dB, system noise 290 K, and required C/N0 50 dB-Hz, the link margin is ${q(linkMargin)} dB.`,
    },
    {
      toolId: 'cabin-atmosphere',
      sentence: `With free volume 10 m^3, temperature 22 C, total pressure 101.325 kPa, dry oxygen fraction 0.21, initial ppCO2 2 mmHg, relative humidity 0.4, 3 crew, nominal activity, and 8 h, the cabin oxygen partial pressure is ${q(cabinOxygen)} Pa.`,
    },
    {
      toolId: 'j2-drift',
      sentence: `With Earth mu = ${EARTH_MU} m^3/s^2, Earth J2 = ${EARTH_J2}, semi-major axis 6778.137 km, eccentricity 0.001, and inclination 51.6 deg, the J2 nodal rate is ${q(j2Raan)} rad/s.`,
    },
  ]
}

const WORKED_EXAMPLES = buildWorkedExamples()

const BY_ID = new Map(WORKED_EXAMPLES.map((example) => [example.toolId, example]))

export function workedExamples(): readonly WorkedExample[] {
  return WORKED_EXAMPLES
}

export function workedExampleSentence(toolId: string): string | null {
  return BY_ID.get(toolId)?.sentence ?? null
}
