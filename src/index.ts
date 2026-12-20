import { point, type Units } from '@turf/helpers';
import ngeohash from 'ngeohash';
import { distance } from '@turf/distance';
import { booleanPointInPolygon as isPointInPolygon } from '@turf/boolean-point-in-polygon';
import type { Feature, MultiPolygon, Point, Polygon } from 'geojson';

/**
 * Units enum
 * @enum {number}
 */
enum UnitsEnum {
  Kilometers = 'kilometers',
  Meters = 'meters',
}

export type Coord = {
  latitude: number;
  longitude: number;
};

const KM_TO_METERS = 1000;

/**
 * Checks if destination point is inside radius
 *
 * @param {Point} from Geographic point from
 * @param {Feature<Point>} to Geographic point to
 * @param {number} radius The radius in which to find neighboring geohashes
 * @param {Units} units Units for radius
 * @returns {boolean} Whether the point is inside radius
 */
function isInRadius(
  from: Feature<Point>,
  to: Feature<Point>,
  radius: number,
  units: Units
): boolean {
  const unitsToUse = units === UnitsEnum.Meters ? UnitsEnum.Kilometers : units;

  let dist = distance(from, to, { units: unitsToUse });
  if (units === UnitsEnum.Meters) {
    dist *= KM_TO_METERS;
  }

  return dist <= radius;
}

/**
 * Checks if geohash is inside masking shape
 *
 * @param {string} geohash Geohash to check
 * @param {Polygon | MultiPolygon} mask GeoJSON to see if geohash is inside of
 * @return {boolean} Whether the geohash is inside mask
 */
function isInMask(geohash: string, mask: Polygon | MultiPolygon): boolean {
  const [minLat, minLon, maxLat, maxLon] = ngeohash.decode_bbox(geohash);
  const centroid = ngeohash.decode(geohash);

  if (
    isPointInPolygon([centroid.longitude, centroid.latitude], mask, {
      ignoreBoundary: true,
    })
  ) {
    return true;
  }

  const points = [
    [minLon, minLat],
    [minLon, maxLat],
    [maxLon, minLat],
    [maxLon, maxLat],
  ];

  return points.some(([longitude, latitude]) =>
    isPointInPolygon([longitude, latitude], mask, { ignoreBoundary: true })
  );
}

/**
 * Gets geohashes of a certain precision near the given coordinate
 *
 * @param {Coord} coord The central coordinate
 * @param {number} precision The geohash precision
 * @param {number} radius The radius in which to find neighboring geohashes
 * @param {('miles'|'kilometers'|'meters')} units Units for radius
 * @param {Feature<Polygon | MultiPolygon>} [maskPolygon] Polygon to use as mask to filter geohashes by their centroid
 * @returns {string[]} Array of neighbouring geohashes in radius
 */
export default function getHashesNear(
  coord: Coord,
  precision: number,
  radius: number,
  units: Units,
  maskPolygon?: Polygon | MultiPolygon
): string[] {
  if (
    !coord ||
    !Number.isFinite(coord.latitude) ||
    !Number.isFinite(coord.longitude) ||
    coord.latitude < -90 ||
    coord.latitude > 90 ||
    coord.longitude < -180 ||
    coord.longitude > 180
  ) {
    throw new RangeError(
      'Invalid coordinate: latitude must be within [-90, 90] and longitude within [-180, 180]'
    );
  }
  if (!Number.isInteger(precision) || precision < 1) {
    throw new RangeError('Invalid precision: must be a positive integer');
  }
  if (!Number.isFinite(radius) || radius < 0) {
    throw new RangeError('Invalid radius: must be a non-negative finite number');
  }

  const { latitude: originLatitude, longitude: originLongitude } = coord;
  const origin = point([originLongitude, originLatitude]);
  const encodedOrigin = ngeohash.encode(originLatitude, originLongitude, precision);

  const checked: Set<string> = new Set();
  const toCheck: Set<string> = new Set();
  const valid: string[] = [];

  toCheck.add(encodedOrigin);
  for (const hash of ngeohash.neighbors(encodedOrigin)) {
    toCheck.add(hash);
  }

  function finishedWithHash(hash: string): void {
    toCheck.delete(hash);
    checked.add(hash);
  }

  function proceedWithLoop(hash: string, latitude: number, longitude: number): void {
    const destination = point([longitude, latitude]);
    if (hash === encodedOrigin || isInRadius(origin, destination, radius, units)) {
      valid.push(hash);

      for (const neighbour of ngeohash.neighbors(hash).filter((d) => !checked.has(d))) {
        toCheck.add(neighbour);
      }
    }
    finishedWithHash(hash);
  }

  const empty = 0;

  while (toCheck.size > empty) {
    const iterator = toCheck.keys();
    const hash = iterator.next().value as string;
    const { latitude, longitude } = ngeohash.decode(hash);
    if (maskPolygon) {
      const passesCheck =
        isInMask(hash, maskPolygon) ||
        (hash === encodedOrigin && isPointInPolygon(origin, maskPolygon));
      if (passesCheck) {
        proceedWithLoop(hash, latitude, longitude);
      } else {
        finishedWithHash(hash);
      }
    } else {
      proceedWithLoop(hash, latitude, longitude);
    }
  }

  return valid;
}
