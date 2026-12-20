/* eslint-disable @typescript-eslint/no-magic-numbers */
import getHashesNear from '../src/index.js';
import distance from '@turf/distance';
import { point } from '@turf/helpers';
import { encode, decode } from 'ngeohash';
import type { Feature, Polygon } from 'geojson';
import { expect, describe, it } from 'vitest';

const bigMask: Feature<Polygon> = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-4.592285156249999, 39.41497702499074],
        [-2.373046875, 39.41497702499074],
        [-2.373046875, 41.611335399441735],
        [-4.592285156249999, 41.611335399441735],
        [-4.592285156249999, 39.41497702499074],
      ],
    ],
  },
};

const smallMask: Feature<Polygon> = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-3.694667816162109, 40.45465411266823],
        [-3.6927795410156246, 40.45465411266823],
        [-3.6927795410156246, 40.45648277516808],
        [-3.694667816162109, 40.45648277516808],
        [-3.694667816162109, 40.45465411266823],
      ],
    ],
  },
};

const coord = [-3.693636, 40.455438];
const radius = 500;
const units = 'meters';
const precision = 7;
const originCoord = {
  latitude: coord[1],
  longitude: coord[0],
};

const hashesNear = getHashesNear(originCoord, precision, radius, units);

describe('Obtaining neighbouring geohashes', () => {
  it('Getting finite number of geohashes inside area', () => {
    expect(hashesNear.length).toBeLessThan(Number.POSITIVE_INFINITY);
  });

  it('Resulting geohashes should be of desired length', () => {
    const [firstElement] = hashesNear;
    expect(firstElement.length).toBe(precision);
  });

  it('No resulting geohashes should be outside radius', () => {
    const origin = point(coord);
    const distanceConversion = 1000;
    const empty = 0;
    const outsideRadius = hashesNear.filter((d) => {
      const { latitude, longitude } = decode(d);
      const destination = point([longitude, latitude]);
      const dist =
        distance(origin, destination, {
          units: 'kilometers',
        }) * distanceConversion;
      return dist > radius;
    });
    expect(outsideRadius.length).toBe(empty);
  });

  it('Supports non-meter radius units', () => {
    const hashesInKm = getHashesNear(originCoord, precision, radius / 1000, 'kilometers');
    expect(hashesInKm).toStrictEqual(hashesNear);
  });
});

describe('Test masking radius with GeoJSON', () => {
  it('Should return the same geohashes in radios if mask is bigger than radios', () => {
    const hashesNearWithMask = getHashesNear(
      originCoord,
      precision,
      radius,
      units,
      bigMask.geometry
    );

    expect(hashesNearWithMask).toStrictEqual(hashesNear);
  });

  it('Should return the less geohashes in radios if mask is smaller than radios', () => {
    const hashesNearWithMask = getHashesNear(
      originCoord,
      precision,
      radius,
      units,
      smallMask.geometry
    );

    expect(hashesNearWithMask.length).toBeLessThan(hashesNear.length);
  });

  it('Should include the origin geohash for small radii', () => {
    const encodedOrigin = encode(originCoord.latitude, originCoord.longitude, precision);
    const centroid = decode(encodedOrigin);
    const result = getHashesNear(centroid, precision, 1, 'meters');

    expect(result).toStrictEqual([encodedOrigin]);
  });

  it('Should include the origin geohash even when radius is smaller than distance to cell centroid', () => {
    expect(getHashesNear({ latitude: 0, longitude: 0 }, 3, 1, 'meters')).toStrictEqual(['7zz']);
  });

  it('Should match geohashes inside mask using decoded bbox lat/lon order', () => {
    const southernCoord = { latitude: -33.8688, longitude: 151.2093 };
    const southernOrigin = encode(southernCoord.latitude, southernCoord.longitude, 7);
    const mask: Feature<Polygon> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [151.2, -33.88],
            [151.22, -33.88],
            [151.22, -33.85],
            [151.2, -33.85],
            [151.2, -33.88],
          ],
        ],
      },
    };
    const result = getHashesNear(southernCoord, 7, 300, 'meters', mask.geometry);

    expect(result).toContain(southernOrigin);
  });

  it('Should include the origin geohash when a small mask lies wholly inside the origin cell around coord', () => {
    const tinyMask: Polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [0.09, 0.09],
          [0.11, 0.09],
          [0.11, 0.11],
          [0.09, 0.11],
          [0.09, 0.09],
        ],
      ],
    };

    expect(
      getHashesNear({ latitude: 0.1, longitude: 0.1 }, 3, 1, 'meters', tinyMask)
    ).toStrictEqual(['s00']);
    expect(
      getHashesNear({ latitude: 0.5, longitude: 0.5 }, 3, 1, 'meters', tinyMask)
    ).toStrictEqual([]);
  });
});

describe('Input validation', () => {
  it('Rejects out-of-range or non-finite coordinates', () => {
    expect(() => getHashesNear({ latitude: 91, longitude: 0 }, 7, 100, 'meters')).toThrow(
      RangeError
    );
    expect(() => getHashesNear({ latitude: 0, longitude: -181 }, 7, 100, 'meters')).toThrow(
      RangeError
    );
    expect(() => getHashesNear({ latitude: Number.NaN, longitude: 0 }, 7, 100, 'meters')).toThrow(
      RangeError
    );
  });

  it('Rejects invalid precision', () => {
    expect(() => getHashesNear(originCoord, 0, 100, 'meters')).toThrow(RangeError);
    expect(() => getHashesNear(originCoord, 1.5, 100, 'meters')).toThrow(RangeError);
  });

  it('Rejects negative or non-finite radius', () => {
    expect(() => getHashesNear(originCoord, 7, -1, 'meters')).toThrow(RangeError);
    expect(() => getHashesNear(originCoord, 7, Number.NaN, 'meters')).toThrow(RangeError);
  });
});
