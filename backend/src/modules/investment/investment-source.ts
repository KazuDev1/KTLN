/** Legacy primary records have no transferOriginId; secondary records always do. */
export function isSecondaryTransferPosition(position: {
  transferOriginId?: string | null;
}) {
  return Boolean(position.transferOriginId);
}

export const PRIMARY_COMMITTED_STATUSES = [
  'CONFIRMED',
  'ACTIVE',
  'COMPLETED',
  'TRANSFERRED',
] as const;
export const PRIMARY_COMMITTED_FILTER = {
  transferOriginId: null,
  status: { $in: [...PRIMARY_COMMITTED_STATUSES] },
};

/** Use in staff reporting pipelines: historical primary funding, including exited sellers. */
export const PRIMARY_VOLUME_CONDITION = {
  $and: [
    { $eq: [{ $ifNull: ['$transferOriginId', null] }, null] },
    { $in: ['$status', [...PRIMARY_COMMITTED_STATUSES]] },
  ],
};
