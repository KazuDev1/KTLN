import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCarouselCardWidth,
  getCreditGaugeMetrics,
  getDocumentFrameHeight,
  getFaceCameraMetrics,
  getGridItemWidth,
  getPaginationControlConfig,
  getSafeKeyboardBehavior,
  getSignaturePadHeight,
  getViewportMetrics,
  resolveBreakpoint,
} from '../src/theme/responsive.ts';

test('resolveBreakpoint classifies compact, phone, tablet, and expanded widths', () => {
  assert.equal(resolveBreakpoint(320), 'compact');
  assert.equal(resolveBreakpoint(359), 'compact');
  assert.equal(resolveBreakpoint(360), 'phone');
  assert.equal(resolveBreakpoint(430), 'phone');
  assert.equal(resolveBreakpoint(599), 'phone');
  assert.equal(resolveBreakpoint(600), 'tablet');
  assert.equal(resolveBreakpoint(768), 'tablet');
  assert.equal(resolveBreakpoint(839), 'tablet');
  assert.equal(resolveBreakpoint(840), 'expanded');
  assert.equal(resolveBreakpoint(1024), 'expanded');
});

test('getViewportMetrics computes consistent device matrix properties', () => {
  const se = getViewportMetrics({ width: 320, height: 568 });
  assert.equal(se.breakpoint, 'compact');
  assert.equal(se.isCompact, true);
  assert.equal(se.isTablet, false);
  assert.equal(se.isShortHeight, true);
  assert.equal(se.listColumns, 1);
  assert.equal(se.horizontalPadding, 10);
  assert.equal(se.modalMaxWidth, 300);

  const phone = getViewportMetrics({ width: 390, height: 844 });
  assert.equal(phone.breakpoint, 'phone');
  assert.equal(phone.isCompact, false);
  assert.equal(phone.isTablet, false);
  assert.equal(phone.isShortHeight, false);
  assert.equal(phone.listColumns, 1);
  assert.equal(phone.formMaxWidth, 460);
  assert.equal(phone.contentMaxWidth, 560);
  assert.equal(phone.modalMaxWidth, 366);

  const phoneMax = getViewportMetrics({ width: 430, height: 932 });
  assert.equal(phoneMax.modalMaxWidth, 406);

  const foldable = getViewportMetrics({ width: 673, height: 841 });
  assert.equal(foldable.breakpoint, 'tablet');
  assert.equal(foldable.isTablet, true);
  assert.equal(foldable.listColumns, 2);
  assert.equal(foldable.contentMaxWidth, 720);
  assert.equal(foldable.modalMaxWidth, 420);

  const ipadLandscape = getViewportMetrics({ width: 1024, height: 768 });
  assert.equal(ipadLandscape.breakpoint, 'expanded');
  assert.equal(ipadLandscape.isLandscape, true);
  assert.equal(ipadLandscape.isTablet, true);
  assert.equal(ipadLandscape.isExpanded, true);
  assert.equal(ipadLandscape.listColumns, 2);
  assert.equal(ipadLandscape.contentMaxWidth, 960);
  assert.equal(ipadLandscape.formMaxWidth, 520);

  const shortLandscape = getViewportMetrics({ width: 667, height: 375 });
  assert.equal(shortLandscape.isLandscape, true);
  assert.equal(shortLandscape.isShortHeight, true);
});

test('carousel, grid, camera, gauge, signature, and pagination helpers adapt cleanly', () => {
  const se = getViewportMetrics({ width: 320, height: 568 });
  const tablet = getViewportMetrics({ width: 768, height: 1024 });
  const expanded = getViewportMetrics({ width: 1024, height: 768 });

  assert.equal(getCarouselCardWidth(se), 300);
  assert.equal(getCarouselCardWidth(tablet), 335);
  assert.equal(getCarouselCardWidth(expanded), 380);

  assert.equal(getGridItemWidth(680, 2, 12), 334);
  assert.equal(getDocumentFrameHeight(568, true), 148);
  assert.equal(getDocumentFrameHeight(1024, false), 240);

  const camCompact = getFaceCameraMetrics(se);
  assert.equal(camCompact.cameraDiameter, 184);
  assert.ok(camCompact.faceGuideWidth < camCompact.cameraDiameter);

  const camTablet = getFaceCameraMetrics(tablet);
  assert.equal(camTablet.cameraDiameter, 280);

  const smallGauge = getCreditGaugeMetrics(260);
  assert.ok(smallGauge.scoreFontSize < 40);
  assert.ok(smallGauge.scale < 1);

  assert.equal(getSignaturePadHeight(se), 132);
  assert.equal(getSignaturePadHeight(tablet), 180);

  assert.deepEqual(getPaginationControlConfig(se), {
    buttonSize: 32,
    gap: 4,
    preferStepper: true,
  });

  assert.equal(getSafeKeyboardBehavior('ios', false), 'padding');
  assert.equal(getSafeKeyboardBehavior('android', true), 'height');
  assert.equal(getSafeKeyboardBehavior('android', false), undefined);
});
