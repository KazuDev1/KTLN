import { modernBankingColors } from '@/theme/tokens';
/**
 * EkycAuthImage — Hiển thị ảnh eKYC được bảo vệ bởi access token.
 *
 * Quy tắc hiển thị:
 * 1. Nếu `localUri` (file://) còn hợp lệ → hiển thị ngay, không cần network.
 * 2. Nếu `remoteAvailable` và không có `localUri` → fetch binary qua Backend
 *    (GET /api/v1/ekyc/documents/:side/content với Bearer token) → render.
 * 3. Loading indicator trong khi fetch.
 * 4. Error state với nút "Thử lại" khi không load được.
 * 5. Không bao giờ truy cập URL MinIO trực tiếp.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  ImageStyle,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getDocumentStreamPath } from '@/features/ekyc/api/ekyc.api';
import { authenticatedRequest } from '@/services/api/authenticated-request';
import { useI18n } from '@/i18n/i18n-provider';

type Side = 'front' | 'back' | 'selfie';

type Props = {
  /** Ảnh file:// vừa chụp trên thiết bị — ưu tiên hàng đầu */
  localUri: string | null;
  /** Backend đã lưu tài liệu này — nếu true và localUri null thì fetch từ backend */
  remoteAvailable: boolean;
  side: Side;
  style?: ImageStyle;
};

/**
 * Fetch binary ảnh từ backend (với Bearer token) và trả về data URL base64.
 * Sử dụng interceptor chung để token refresh chỉ xảy ra tại một nơi.
 */
async function fetchDocumentAsDataUrl(side: Side): Promise<string> {
  const path = getDocumentStreamPath(side);
  const response = await authenticatedRequest(path, { method: 'GET' });

  if (!response.ok) throw new Error(`HTTP_${response.status}`);

  const buf = await response.arrayBuffer();
  const contentType = response.headers.get('Content-Type') ?? 'image/jpeg';
  return bufferToDataUrl(buf, contentType);
}

function bufferToDataUrl(buffer: ArrayBuffer, contentType: string): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary);
  return `data:${contentType};base64,${b64}`;
}

export function EkycAuthImage({ localUri, remoteAvailable, side, style }: Props) {
  const { t } = useI18n();
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(remoteAvailable && !localUri));
  const [imageLoaded, setImageLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const [pulse] = useState(() => new Animated.Value(0.55));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { duration: 850, toValue: 1, useNativeDriver: true }),
        Animated.timing(pulse, { duration: 850, toValue: 0.55, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const load = useCallback(async () => {
    if (!mountedRef.current) return;
    setLoading(true);
    setError(null);
    try {
      const url = await fetchDocumentAsDataUrl(side);
      if (mountedRef.current) setDataUrl(url);
    } catch (err) {
      if (mountedRef.current) {
        const msg = err instanceof Error ? err.message : 'UNKNOWN';
        setError(msg);
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [side]);

  useEffect(() => {
    mountedRef.current = true;
    const timeout = setTimeout(() => {
      if (!mountedRef.current) return;
      setDataUrl(null);
      setError(null);
      setImageLoaded(false);
      setLoading(Boolean(remoteAvailable && !localUri));
    }, 0);
    return () => {
      mountedRef.current = false;
      clearTimeout(timeout);
    };
  }, [localUri, remoteAvailable, side]);

  useEffect(() => {
    // Chỉ fetch từ backend khi không có local URI nhưng server đã có ảnh
    if (!localUri && remoteAvailable) {
      const timeout = setTimeout(() => {
        void load();
      }, 0);
      return () => clearTimeout(timeout);
    }
  }, [localUri, remoteAvailable, load]);

  const displayUri = localUri ?? dataUrl;

  if (displayUri) {
    return (
      <View style={[styles.imageFrame, style]}>
        <Image
          onLoad={() => setImageLoaded(true)}
          onLoadStart={() => setImageLoaded(false)}
          resizeMode="cover"
          source={{ uri: displayUri }}
          style={[styles.image, { opacity: imageLoaded ? 1 : 0 }]}
        />
        {!imageLoaded ? <Animated.View style={[styles.thumbnailSkeleton, { opacity: pulse }]} /> : null}
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.center, styles.loadingSkeleton, style]}>
        <Animated.View style={[styles.skeletonPhoto, { opacity: pulse }]} />
        <Animated.View style={[styles.skeletonLine, styles.skeletonLineWide, { opacity: pulse }]} />
        <Animated.View style={[styles.skeletonLine, styles.skeletonLineShort, { opacity: pulse }]} />
      </View>
    );
  }

  if (error && remoteAvailable) {
    return (
      <Pressable onPress={load} style={[styles.center, style]}>
        <Text style={styles.errorText}>{t('ui.ekyc.imageLoadFailed')}</Text>
        <Text style={styles.retryText}>{t('ui.ekyc.tapToRetry')}</Text>
      </Pressable>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  loadingSkeleton: {
    gap: 8,
    overflow: 'hidden',
  },
  skeletonPhoto: {
    backgroundColor: 'rgba(148,163,184,0.22)',
    borderRadius: 16,
    height: 56,
    width: 56,
  },
  skeletonLine: {
    backgroundColor: 'rgba(148,163,184,0.20)',
    borderRadius: 999,
    height: 10,
  },
  skeletonLineWide: {
    width: '44%',
  },
  skeletonLineShort: {
    width: '28%',
  },
  errorText: {
    color: modernBankingColors.error,
    fontSize: 13,
    fontWeight: '600',
  },
  image: {
    height: '100%',
    width: '100%',
  },
  imageFrame: {
    height: '100%',
    overflow: 'hidden',
    position: 'relative',
    width: '100%',
  },
  retryText: {
    color: modernBankingColors.primary,
    fontSize: 12,
    marginTop: 4,
    textDecorationLine: 'underline',
  },
  thumbnailSkeleton: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    backgroundColor: 'rgba(148,163,184,0.22)',
    borderRadius: 8,
  },
});
