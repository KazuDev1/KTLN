import { useLocalSearchParams, useRouter } from 'expo-router';
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { WebView } from 'react-native-webview';
import { useCallback, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Download } from 'lucide-react-native';
import { ActivityIndicator, Platform, Pressable, Share, StyleSheet, View } from 'react-native';

import { ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { appAlert } from '@/components/ui/app-alert-host';
import {
apiErrorMessage,
financeApi,
FinanceApiError,
useFinanceResource,
} from '@/features/finance/api/finance.api';
import { GradientHeader } from '@/components/navigation/app-header';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

import pdfViewerScriptModule from '../../../../assets/pdfjs/pdf.min.pdf';
import pdfWorkerScriptModule from '../../../../assets/pdfjs/pdf.worker.min.pdf';

function fillTemplate(template: string, value: string | number) {
  return template.replace('{{version}}', String(value));
}

function bytesToDataUrl(bytes: Uint8Array, contentType: string): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return `data:${contentType};base64,${btoa(binary)}`;
}

function buildContractFileName(loanId: string, version: number, isFinal: boolean): string {
  const safeId = loanId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-10).toUpperCase() || 'LOAN';
  const kind = isFinal ? 'FINAL' : 'OFFER';
  return `PERA-HD-${kind}-${safeId}-v${version}.pdf`;
}

const pdfViewerScriptAsset = Asset.fromModule(pdfViewerScriptModule);
const pdfWorkerScriptAsset = Asset.fromModule(pdfWorkerScriptModule);

async function readBundledAsset(asset: Asset): Promise<string> {
  await asset.downloadAsync();
  const localUri = asset.localUri ?? asset.uri;
  if (!localUri) throw new Error('PDF_VIEWER_ASSET_UNAVAILABLE');
  return new File(localUri).text();
}

function pdfViewerHtml(pdfBase64: string, viewerScript: string, workerScript: string): string {
  const safeViewerScript = JSON.stringify(viewerScript).replace(/</g, '\\u003c');
  const safeWorkerScript = JSON.stringify(workerScript).replace(/</g, '\\u003c');
  return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=3">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; font-src data: blob:; img-src data: blob:">
  <style>
    html, body { margin: 0; padding: 0; background: #f8f9ff; }
    body { font-family: sans-serif; padding: 12px 8px 24px; }
    #status { color: #6b7280; font-size: 14px; text-align: center; padding: 18px; }
    .page { background: white; box-shadow: 0 1px 5px rgba(15,23,42,.18); margin: 0 auto 14px; max-width: 100%; overflow: hidden; }
    canvas { display: block; height: auto; max-width: 100%; width: 100%; }
  </style>
</head>
<body>
  <div id="status">Loading contract…</div>
  <main id="pages"></main>
  <script>
    const pdfBase64 = ${JSON.stringify(pdfBase64)};
    const describeError = (error) => {
      if (error instanceof Error) {
        return JSON.stringify({ name: error.name, message: error.message, stack: error.stack });
      }
      if (error && typeof error === 'object') {
        try {
          return JSON.stringify(error, Object.getOwnPropertyNames(error));
        } catch (_) {}
      }
      return String(error);
    };
    const report = (message) => {
      try {
        window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'error', message: String(message) }));
      } catch (_) {}
    };
    window.onerror = (message, source, line, column, error) => {
      report(describeError(error ?? message) + ' @' + String(source ?? 'inline') + ':' + String(line ?? 0) + ':' + String(column ?? 0));
    };
    const status = document.getElementById('status');
    const pages = document.getElementById('pages');
    const render = async () => {
      const raw = atob(pdfBase64);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
      const viewerUrl = URL.createObjectURL(new Blob([${safeViewerScript}], { type: 'application/javascript' }));
      const workerUrl = URL.createObjectURL(new Blob([${safeWorkerScript}], { type: 'application/javascript' }));
      let pdfjs;
      try {
        pdfjs = await import(viewerUrl);
        // Inline WebViews can have an opaque origin, which blocks module workers.
        globalThis.pdfjsWorker = await import(workerUrl);
      } finally {
        URL.revokeObjectURL(viewerUrl);
        URL.revokeObjectURL(workerUrl);
      }
      const pdf = await pdfjs.getDocument({
        data: bytes,
        isEvalSupported: false,
      }).promise;
      status.remove();
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const baseViewport = page.getViewport({ scale: 1 });
        const targetCssWidth = Math.min(Math.max(window.innerWidth - 16, 280), 860);
        const dpr = Math.min(window.devicePixelRatio || 1.5, 2.5);
        const renderScale = Math.max(1.2, (targetCssWidth / baseViewport.width) * dpr);
        const viewport = page.getViewport({ scale: renderScale });
        const wrapper = document.createElement('section');
        wrapper.className = 'page';
        wrapper.style.maxWidth = targetCssWidth + 'px';
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        wrapper.appendChild(canvas);
        pages.appendChild(wrapper);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      }
    };
  </script>
  <script>
    render().catch((error) => report(describeError(error)));
  </script>
</body>
</html>`;
}

type ViewerResource = {
  pdfBytes: Uint8Array;
  pdfDataUrl: string;
  version: number;
  viewerScript: string;
  workerScript: string;
};

export function LoanContractViewerScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale, t } = useI18n();
  const isEn = locale === 'en';
  const { loanId, role, final, revision } =
    useLocalSearchParams<{ loanId?: string; role?: string; final?: string; revision?: string }>();
  const isInvestor = role === 'investor';
  const isFinal = final === 'true';
  const [viewerError, setViewerError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const resource = useFinanceResource<ViewerResource>(
    useCallback(async () => {
      if (!loanId) return Promise.reject(new Error('Missing loan ID'));
      const contract = revision ? await financeApi.signing(loanId)
        : isFinal ? await (isInvestor ? financeApi.investorFinalContract(loanId) : financeApi.finalContract(loanId))
        : (await (isInvestor ? financeApi.investorLoanApplicationReview(loanId) : financeApi.loanApplicationReview(loanId))).contract;
      if (!contract || (revision && revision !== contract.documentHash)) throw new FinanceApiError(409, 'LOAN_CONTRACT_VERSION_MISMATCH');
      const response = revision ? await financeApi.signingContent(loanId) : isFinal
        ? isInvestor
          ? await financeApi.investorFinalContractContent(loanId)
          : await financeApi.finalContractContent(loanId)
        : isInvestor
          ? await financeApi.investorLoanApplicationContractContent(loanId)
          : await financeApi.loanApplicationContractContent(loanId);
      if (!response.ok) {
        throw new FinanceApiError(response.status, 'LOAN_DOCUMENT_UNAVAILABLE');
      }
      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('application/pdf')) {
        throw new Error(`CONTRACT_CONTENT_TYPE_${contentType || 'UNKNOWN'}`);
      }
      const [viewerScript, workerScript] = await Promise.all([
        readBundledAsset(pdfViewerScriptAsset),
        readBundledAsset(pdfWorkerScriptAsset),
      ]);
      const pdfBytes = new Uint8Array(await response.arrayBuffer());
      return {
        pdfBytes,
        pdfDataUrl: bytesToDataUrl(pdfBytes, 'application/pdf'),
        version: contract.version ?? 1,
        viewerScript,
        workerScript,
      };
    }, [loanId, isInvestor, isFinal, revision]),
  );

  const retry = () => {
    setViewerError(false);
    resource.reload();
  };

  const handleDownloadContract = useCallback(async () => {
    const pdfBytes = resource.data?.pdfBytes;
    const activeContract = resource.data;
    if (!pdfBytes || !activeContract || !loanId || downloading) return;

    const fileName = buildContractFileName(loanId, activeContract.version || 1, isFinal);
    setDownloading(true);

    try {
      if (Platform.OS === 'web') {
        const blobBytes = new Uint8Array(pdfBytes);
        const blob = new Blob([blobBytes], { type: 'application/pdf' });
        const blobUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = blobUrl;
        anchor.download = fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(blobUrl);
        return;
      }

      if (Platform.OS === 'android') {
        const directory = await Directory.pickDirectoryAsync();
        const savedFile = directory.createFile(fileName, 'application/pdf');
        savedFile.write(pdfBytes);
        await appAlert.show({
          message: isEn ? `Saved as ${fileName}` : `Đã lưu tệp ${fileName}`,
          title: isEn ? 'Contract downloaded' : 'Đã tải hợp đồng',
          tone: 'success',
        });
        return;
      }

      const tempFile = new File(Paths.cache, fileName);
      tempFile.create({ overwrite: true });
      tempFile.write(pdfBytes);
      await Share.share({
        title: fileName,
        url: tempFile.uri,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/cancel/i.test(message)) return;
      await appAlert.show({
        message: isEn
          ? 'Could not save the contract PDF. Please try again.'
          : 'Không thể lưu tệp PDF hợp đồng. Vui lòng thử lại.',
        title: isEn ? 'Download failed' : 'Tải hợp đồng thất bại',
        tone: 'danger',
      });
    } finally {
      setDownloading(false);
    }
  }, [downloading, isEn, isFinal, loanId, resource.data]);

  if (resource.loading) {
    return (
      <View style={{ backgroundColor: theme.background, flex: 1 }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          onBack={() => router.back()}
          subtitle={t('finance.loanApplicationReview.subtitle')}
          title={t('finance.loanApplicationReview.loanContract')}
        />
        <LoadingState label={t('common.loading')} />
      </View>
    );
  }

  const contract = resource.data;
  if (resource.error || !contract || !resource.data?.pdfDataUrl || viewerError) {
    return (
      <View style={{ backgroundColor: theme.background, flex: 1 }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          onBack={() => router.back()}
          subtitle={contract ? fillTemplate(t('finance.loanApplicationReview.contractVersion'), contract.version) : t('finance.loanApplicationReview.subtitle')}
          title={t('finance.loanApplicationReview.loanContract')}
        />
        <ErrorState
          message={resource.error ? apiErrorMessage(resource.error) : t('finance.loanApplicationReview.documentUnavailable')}
          onRetry={retry}
        />
      </View>
    );
  }

  return (
    <View style={{ backgroundColor: theme.background, flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        rightAction={
          <Pressable
            accessibilityLabel={isEn ? 'Download contract' : 'Tải hợp đồng'}
            accessibilityRole="button"
            disabled={downloading}
            onPress={() => void handleDownloadContract()}
            style={({ pressed }) => [
              styles.downloadBtn,
              {
                backgroundColor: theme.surfaceSecondary,
                borderColor: theme.border,
                opacity: downloading ? 0.6 : pressed ? 0.7 : 1,
              },
            ]}
          >
            {downloading ? (
              <ActivityIndicator color={theme.foreground} size="small" />
            ) : (
              <Download color={theme.foreground} size={18} strokeWidth={1.9} />
            )}
          </Pressable>
        }
        subtitle={fillTemplate(t('finance.loanApplicationReview.contractVersion'), contract.version)}
        title={t('finance.loanApplicationReview.loanContract')}
      />
      <WebView
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        domStorageEnabled={false}
        javaScriptEnabled
        onError={() => {
          setViewerError(true);
        }}
        onHttpError={({ nativeEvent }) => {
          if (nativeEvent.statusCode >= 400) setViewerError(true);
        }}
        onMessage={(event) => {
          try {
            const message = JSON.parse(event.nativeEvent.data) as { message?: string; type?: string };
            if (message.type === 'error') {
              setViewerError(true);
            }
          } catch {
            setViewerError(true);
          }
        }}
        onShouldStartLoadWithRequest={({ url }) => url === 'about:blank'}
        originWhitelist={['*']}
        renderLoading={() => <LoadingState label={t('common.loading')} />}
        setSupportMultipleWindows={false}
        source={{ html: pdfViewerHtml(resource.data.pdfDataUrl.replace(/^data:application\/pdf;base64,/, ''), resource.data.viewerScript, resource.data.workerScript), baseUrl: 'about:blank' }}
        startInLoadingState
        style={{ backgroundColor: theme.background, flex: 1 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  downloadBtn: {
    alignItems: 'center',
    borderRadius: 17,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
});
