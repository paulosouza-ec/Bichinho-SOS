const test = require('node:test');
const assert = require('node:assert/strict');
const { parseOptionalCoordinates } = require('./reports.helpers');
const { getReportStatusTransition } = require('./reports.rules');

test('parseOptionalCoordinates accepts omitted and valid boundary coordinates', async (t) => {
  await t.test('both coordinates omitted', () => {
    assert.deepEqual(parseOptionalCoordinates(undefined, undefined), {
      provided: false,
      latitude: null,
      longitude: null,
    });
  });

  await t.test('numeric strings at valid boundaries', () => {
    assert.deepEqual(parseOptionalCoordinates('-90', '180'), {
      provided: true,
      latitude: -90,
      longitude: 180,
    });
  });
});

test('parseOptionalCoordinates rejects incomplete and out-of-range values', () => {
  assert.deepEqual(parseOptionalCoordinates(-23.5, undefined), {
    error: 'Informe latitude e longitude juntas.',
  });
  assert.deepEqual(parseOptionalCoordinates(90.1, 0), {
    error: 'Coordenadas geográficas inválidas.',
  });
  assert.deepEqual(parseOptionalCoordinates(0, Number.NaN), {
    error: 'Coordenadas geográficas inválidas.',
  });
});

test('report status transitions enforce assignment and resolution rules', async (t) => {
  await t.test('an agency can claim a pending report', () => {
    assert.deepEqual(
      getReportStatusTransition({
        currentStatus: 'pending',
        requestedStatus: 'in_progress',
        currentAgencyId: null,
        actorAgencyId: 7,
      }),
      {
        allowed: true,
        action: 'assign',
        status: 'in_progress',
        assignedAgencyId: 7,
      }
    );
  });

  await t.test('a different agency cannot finalize an assigned report', () => {
    const result = getReportStatusTransition({
      currentStatus: 'in_progress',
      requestedStatus: 'resolved',
      currentAgencyId: 7,
      actorAgencyId: 8,
      resolutionNote: 'Resgatado',
    });

    assert.equal(result.allowed, false);
    assert.equal(result.statusCode, 403);
  });

  await t.test('finalization requires a public note or photo', () => {
    const result = getReportStatusTransition({
      currentStatus: 'in_progress',
      requestedStatus: 'resolved',
      currentAgencyId: 7,
      actorAgencyId: 7,
      resolutionNote: '  ',
    });

    assert.equal(result.allowed, false);
    assert.equal(result.statusCode, 400);
  });

  await t.test('finalization trims the note and accepts a photo', () => {
    assert.deepEqual(
      getReportStatusTransition({
        currentStatus: 'in_progress',
        requestedStatus: 'resolved',
        currentAgencyId: 7,
        actorAgencyId: 7,
        resolutionNote: '  Animal resgatado.  ',
        resolutionPhotoUri: ' https://example.com/resolution.jpg ',
      }),
      {
        allowed: true,
        action: 'finalize',
        status: 'resolved',
        resolutionNote: 'Animal resgatado.',
        resolutionPhotoUri: 'https://example.com/resolution.jpg',
      }
    );
  });

  await t.test('unknown statuses are rejected', () => {
    const result = getReportStatusTransition({
      currentStatus: 'pending',
      requestedStatus: 'closed',
      currentAgencyId: null,
      actorAgencyId: 7,
    });

    assert.equal(result.allowed, false);
    assert.equal(result.statusCode, 400);
  });
});
