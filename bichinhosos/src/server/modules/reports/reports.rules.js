function getReportStatusTransition({
  currentStatus,
  requestedStatus,
  currentAgencyId,
  actorAgencyId,
  resolutionNote,
  resolutionPhotoUri,
}) {
  if (requestedStatus === 'in_progress') {
    if (currentStatus !== 'pending') {
      return {
        allowed: false,
        statusCode: 400,
        message: 'Este caso não está pendente para ser assumido.',
      };
    }

    return {
      allowed: true,
      action: 'assign',
      status: 'in_progress',
      assignedAgencyId: actorAgencyId,
    };
  }

  if (requestedStatus === 'pending') {
    if (currentStatus !== 'in_progress' || currentAgencyId !== actorAgencyId) {
      return {
        allowed: false,
        statusCode: 403,
        message: 'Você não pode desistir de um caso que não é seu.',
      };
    }

    return { allowed: true, action: 'release', status: 'pending' };
  }

  if (requestedStatus === 'resolved' || requestedStatus === 'invalid') {
    if (currentStatus !== 'in_progress' || currentAgencyId !== actorAgencyId) {
      return {
        allowed: false,
        statusCode: 403,
        message: 'Você não pode resolver um caso que não é seu.',
      };
    }

    const trimmedNote = typeof resolutionNote === 'string' ? resolutionNote.trim() : '';
    const trimmedPhoto =
      typeof resolutionPhotoUri === 'string' && resolutionPhotoUri.trim()
        ? resolutionPhotoUri.trim()
        : null;

    if (!trimmedNote && !trimmedPhoto) {
      return {
        allowed: false,
        statusCode: 400,
        message: 'Informe uma nota ou foto de conclusão pública para finalizar o caso.',
      };
    }

    return {
      allowed: true,
      action: 'finalize',
      status: requestedStatus,
      resolutionNote: trimmedNote || null,
      resolutionPhotoUri: trimmedPhoto,
    };
  }

  return {
    allowed: false,
    statusCode: 400,
    message: 'Status inválido fornecido.',
  };
}

module.exports = { getReportStatusTransition };
