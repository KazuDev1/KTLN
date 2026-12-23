export type Breakpoint = 'compact' | 'phone' | 'tablet' | 'expanded';

export const LAYOUT_WIDTHS = {
  modalCompact: 360,
  modalDefault: 420,
  form: 460,
  content: 560,
  tabBar: 600,
  sheet: 620,
  tabletContent: 720,
  expandedContent: 960,
} as const;

export type ViewportMetrics = {
  width: number;
  height: number;
  breakpoint: Breakpoint;
  isCompact: boolean;
  isTablet: boolean;
  isExpanded: boolean;
  isLandscape: boolean;
  isShortHeight: boolean;
  horizontalPadding: number;
  formMaxWidth: number;
  contentMaxWidth: number;
  modalMaxWidth: number;
  sheetMaxWidth: number;
  tabBarMaxWidth: number;
  listColumns: 1 | 2;
  fontScaleFactor: number;
};

export const BREAKPOINTS = {
  compactMax: 359,
  phoneMax: 599,
  tabletMax: 839,
} as const;

/** Clamp a numeric value within [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  if (min > max) return min;
  return Math.min(Math.max(value, min), max);
}

/** Resolve responsive breakpoint name from viewport width in dp. */
export function resolveBreakpoint(width: number): Breakpoint {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 390;
  if (safeWidth <= BREAKPOINTS.compactMax) return 'compact';
  if (safeWidth <= BREAKPOINTS.phoneMax) return 'phone';
  if (safeWidth <= BREAKPOINTS.tabletMax) return 'tablet';
  return 'expanded';
}

/** Derive responsive layout metrics from current window dimensions. */
export function getViewportMetrics({
  width,
  height,
}: {
  width: number;
  height: number;
}): ViewportMetrics {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 390;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 844;
  const breakpoint = resolveBreakpoint(safeWidth);
  const isCompact = breakpoint === 'compact';
  const isTablet = breakpoint === 'tablet' || breakpoint === 'expanded';
  const isExpanded = breakpoint === 'expanded';
  const isLandscape = safeWidth > safeHeight;
  const isShortHeight = safeHeight < 680;
  const horizontalPadding = isCompact ? 8 : isTablet ? 16 : 10;

  const formMaxWidth = isExpanded ? 520 : LAYOUT_WIDTHS.form;
  const contentMaxWidth = isExpanded
    ? LAYOUT_WIDTHS.expandedContent
    : isTablet
      ? LAYOUT_WIDTHS.tabletContent
      : LAYOUT_WIDTHS.content;
  const modalCap = isCompact ? LAYOUT_WIDTHS.modalCompact : LAYOUT_WIDTHS.modalDefault;
  // Dialog gutters are independent of the page margins.
  const modalInset = isCompact ? 10 : isTablet ? 20 : 12;
  const modalMaxWidth = clamp(
    Math.floor(safeWidth - modalInset * 2),
    Math.min(280, safeWidth),
    modalCap,
  );

  return {
    width: safeWidth,
    height: safeHeight,
    breakpoint,
    isCompact,
    isTablet,
    isExpanded,
    isLandscape,
    isShortHeight,
    horizontalPadding,
    formMaxWidth,
    contentMaxWidth,
    modalMaxWidth,
    sheetMaxWidth: LAYOUT_WIDTHS.sheet,
    tabBarMaxWidth: LAYOUT_WIDTHS.tabBar,
    listColumns: isTablet ? 2 : 1,
    fontScaleFactor: isCompact ? 0.92 : isTablet ? 1.04 : 1,
  };
}

/** Calculate horizontal carousel card width based on viewport size and container cap. */
export function getCarouselCardWidth(
  metrics: ViewportMetrics,
  options?: { maxCardWidth?: number; gap?: number },
): number {
  const gap = options?.gap ?? 10;
  const maxCardWidth = options?.maxCardWidth ?? 380;
  const containerWidth = Math.min(metrics.width, metrics.contentMaxWidth);
  const usableWidth = Math.max(240, containerWidth - metrics.horizontalPadding * 2);

  if (!metrics.isTablet) {
    return usableWidth;
  }

  // Fit 2 side-by-side cards on tablet and allow a peek of the 3rd card on expanded widths.
  return clamp(Math.floor((usableWidth - gap) / 2), 300, maxCardWidth);
}

/** Calculate exact pixel width per column inside a fixed-width container. */
export function getGridItemWidth(containerWidth: number, columns: number, gap: number): number {
  const safeColumns = Math.max(1, Math.floor(columns));
  const totalGap = gap * Math.max(0, safeColumns - 1);
  return Math.max(0, Math.floor((Math.max(0, containerWidth) - totalGap) / safeColumns));
}

/** Calculate responsive eKYC document capture frame height keeping ID-1 proportions within height limits. */
export function getDocumentFrameHeight(viewportHeight: number, compact = false): number {
  const safeHeight = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 844;
  const ratio = compact ? 0.21 : 0.26;
  return clamp(Math.round(safeHeight * ratio), 148, compact ? 195 : 240);
}

/** Calculate responsive face liveness camera circle & guide frame dimensions. */
export function getFaceCameraMetrics(metrics: ViewportMetrics): {
  cameraDiameter: number;
  faceGuideWidth: number;
  faceGuideHeight: number;
  circleOuterSize: number;
  circleInnerSize: number;
} {
  const heightRatio = metrics.isShortHeight ? 0.3 : 0.34;
  const cameraDiameter = clamp(
    Math.round(Math.min(metrics.width - 48, metrics.height * heightRatio)),
    184,
    280,
  );
  const circleOuterSize = clamp(Math.round(cameraDiameter * 0.66), 124, 176);

  return {
    cameraDiameter,
    faceGuideWidth: Math.round(cameraDiameter * 0.71),
    faceGuideHeight: Math.round(cameraDiameter * 0.83),
    circleOuterSize,
    circleInnerSize: Math.round(circleOuterSize * 0.6875),
  };
}

/** Compute scaled typography metrics for CreditScoreGauge from measured wrapper width. */
export function getCreditGaugeMetrics(measuredWidth: number): {
  scale: number;
  scoreFontSize: number;
  scoreLineHeight: number;
  maxScoreFontSize: number;
  subTitleFontSize: number;
  minMaxFontSize: number;
} {
  const safeWidth = Number.isFinite(measuredWidth) && measuredWidth > 0 ? measuredWidth : 340;
  const scale = clamp(safeWidth / 340, 0.72, 1.15);

  return {
    scale,
    scoreFontSize: Math.round(40 * scale),
    scoreLineHeight: Math.round(44 * scale),
    maxScoreFontSize: Math.round(17 * scale),
    subTitleFontSize: Math.max(9.5, Math.round(11 * scale * 10) / 10),
    minMaxFontSize: Math.max(10, Math.round(12 * scale)),
  };
}

/** Return signature pad height matched to viewport height/breakpoint. */
export function getSignaturePadHeight(metrics: ViewportMetrics): number {
  if (metrics.isShortHeight) return 132;
  if (metrics.isCompact) return 140;
  if (metrics.isTablet) return 180;
  return 150;
}

/** Return pagination pill sizing adapted to narrow vs normal viewports. */
export function getPaginationControlConfig(metrics: ViewportMetrics): {
  buttonSize: number;
  gap: number;
  preferStepper: boolean;
} {
  return {
    buttonSize: metrics.isCompact ? 32 : 36,
    gap: metrics.isCompact ? 4 : 8,
    preferStepper: metrics.isCompact,
  };
}

/** Return unified KeyboardAvoidingView behavior for screens and translucent modals. */
export function getSafeKeyboardBehavior(
  platformOS: string,
  insideModal = false,
): 'padding' | 'height' | undefined {
  if (platformOS === 'ios') return 'padding';
  if (platformOS === 'android' && insideModal) return 'height';
  return undefined;
}
