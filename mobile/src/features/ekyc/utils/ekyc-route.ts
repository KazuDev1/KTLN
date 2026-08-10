import { Href } from 'expo-router';

import { EkycProfile, EkycStep } from '@/features/ekyc/types/ekyc.types';

const stepRoutes: Record<EkycStep, Href> = {
  introduction: '/(app)/(tabs)/ekyc',
  'document-front': '/(ekyc)/document-front',
  'document-back': '/(ekyc)/document-back',
  review: '/(ekyc)/review',
  'selfie-capture': '/(ekyc)/selfie-capture',
  consent: '/(ekyc)/consent',
};

export function getEkycRoute(profile: EkycProfile | null): Href {
  if (!profile || profile.status === 'not_started') return stepRoutes.introduction;
  if (profile.status === 'in_progress') {
    // Profiles saved before the flow cleanup can still reference this removed
    // intermediate screen. Send them directly to the information summary.
    if ((profile.currentStep as string) === 'ocr-processing') return stepRoutes.review;
    return stepRoutes[profile.currentStep];
  }
  if (profile.status === 'submitted' || profile.status === 'pending') return '/(ekyc)/pending';
  if (profile.status === 'rejected') return '/(ekyc)/rejected';
  if (profile.status === 'expired') return '/(ekyc)/expired';
  return '/(ekyc)/approved';
}

export function getStepRoute(step: EkycStep): Href {
  return stepRoutes[step];
}
