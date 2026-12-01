import { Href } from 'expo-router';

import { EkycProfile, EkycStep } from '@/features/ekyc/types/ekyc.types';

const stepRoutes: Record<EkycStep, Href> = {
  introduction: '/(app)/ekyc',
  'document-front': '/(ekyc)/document-front',
  'document-back': '/(ekyc)/document-front',
  review: '/(ekyc)/review',
  'selfie-capture': '/(ekyc)/document-front',
  consent: '/(ekyc)/review',
};

export function getEkycRoute(profile: EkycProfile | null): Href {
  if (!profile || profile.status === 'not_started') return stepRoutes.introduction;
  if (profile.status === 'pending_review') return stepRoutes.introduction;
  if (profile.status === 'in_progress') {
    return profile.livenessCompleted && profile.ocrCompleted
      ? stepRoutes.review
      : stepRoutes['document-front'];
  }
  if (profile.status === 'rejected') return '/(ekyc)/rejected';
  if (profile.status === 'expired') return '/(ekyc)/expired';
  return '/(ekyc)/approved';
}

export function getStepRoute(step: EkycStep): Href {
  return stepRoutes[step];
}
