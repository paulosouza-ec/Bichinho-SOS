const VALID_CATEGORIES = new Set(['injured', 'abuse', 'abandoned', 'puppies_at_risk']);
const VALID_URGENCIES = new Set(['high', 'medium', 'low']);

async function ensureReportClassificationColumns(dbPool) {
  await dbPool.query(`
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS author_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS category VARCHAR(50) NOT NULL DEFAULT 'abandoned';
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS urgency VARCHAR(20) NOT NULL DEFAULT 'medium';
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolution_note TEXT;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolution_photo_uri TEXT;
    ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS idx_reports_author_user_id ON reports(author_user_id);
    CREATE INDEX IF NOT EXISTS idx_reports_coordinates ON reports(latitude, longitude);
    CREATE INDEX IF NOT EXISTS idx_reports_category ON reports(category);
    CREATE INDEX IF NOT EXISTS idx_reports_urgency ON reports(urgency);
    UPDATE reports SET author_user_id = user_id WHERE author_user_id IS NULL AND user_id IS NOT NULL;
  `);
}

function parseOptionalCoordinates(rawLat, rawLng) {
  const hasLat = rawLat !== undefined && rawLat !== null && rawLat !== '';
  const hasLng = rawLng !== undefined && rawLng !== null && rawLng !== '';

  if (!hasLat && !hasLng) {
    return { provided: false, latitude: null, longitude: null };
  }
  if (!hasLat || !hasLng) {
    return { error: 'Informe latitude e longitude juntas.' };
  }

  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return { error: 'Coordenadas geográficas inválidas.' };
  }

  return { provided: true, latitude: lat, longitude: lng };
}

function sanitizeReport(report, viewerUserId = null) {
  if (!report) return null;
  const { author_user_id, ...publicReport } = report;
  const ownerId = author_user_id ?? publicReport.user_id ?? null;
  const isOwner = Boolean(
    viewerUserId && ownerId && Number(ownerId) === Number(viewerUserId)
  );

  if (publicReport.is_anonymous) {
    return {
      ...publicReport,
      user_id: null,
      user_name: null,
      user_avatar: null,
      is_owner: isOwner,
    };
  }

  return {
    ...publicReport,
    is_owner: isOwner,
  };
}

function getReportOwnershipClause(isOwner, alias = '', paramIndex = 1) {
  const prefix = alias ? `${alias}.` : '';
  return isOwner
    ? `COALESCE(${prefix}author_user_id, ${prefix}user_id) = $${paramIndex}`
    : `${prefix}user_id = $${paramIndex} AND ${prefix}is_anonymous = false`;
}

module.exports = {
  VALID_CATEGORIES,
  VALID_URGENCIES,
  ensureReportClassificationColumns,
  parseOptionalCoordinates,
  sanitizeReport,
  getReportOwnershipClause,
};
