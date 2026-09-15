import { useLocalSearchParams, useRouter } from 'expo-router';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { WebView } from 'react-native-webview';
import { useCallback, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';

import { ErrorState, LoadingState } from '@/components/finance/finance-ui';
import {
  apiErrorMessage,
  financeApi,
  FinanceApiError,
  type ApiLoanApplicationReview,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

import pdfViewerScriptModule from '../../../../assets/pdfjs/pdf.min.pdf';
import pdfWorkerScriptModule from '../../../../assets/pdfjs/pdf.worker.min.pdf';

function fillTemplate(template: string, value: string | number) {
  return template.replace('{{version}}', String(value));
}

function bufferToDataUrl(buffer: ArrayBuffer, contentType: string): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return `data:${contentType};base64,${btoa(binary)}`;
}

function safeHost(value: string | undefined): string {
  if (!value) return 'unknown';
  try {
    return new URL(value).host || 'inline';
  } catch {
    const match = /^https?:\/\/([^/?#]+)/i.exec(value);
    return match?.[1] ?? 'inline';
  }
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
  const safeViewerScript = viewerScript.replace(/<\/script/gi, '<\\/script');
  const safeWorkerScript = JSON.stringify(workerScript);
  return `<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=3">
  <style>
    html, body { margin: 0; padding: 0; background: #f8f9ff; }
    body { font-family: sans-serif; padding: 12px 0 24px; }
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
      if (!window.pdfjsLib) throw new Error('PDF_JS_UNAVAILABLE');
      const raw = atob(pdfBase64);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
      const workerUrl = URL.createObjectURL(new Blob([${safeWorkerScript}], { type: 'application/javascript' }));
      const worker = new Worker(workerUrl);
      const pdfWorker = new window.pdfjsLib.PDFWorker({ port: worker });
      const pdf = await window.pdfjsLib.getDocument({ data: bytes, worker: pdfWorker }).promise;
      status.remove();
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1.35 });
        const wrapper = document.createElement('section');
        wrapper.className = 'page';
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        wrapper.appendChild(canvas);
        pages.appendChild(wrapper);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      }
    };
  </script>
  <script>${safeViewerScript}</script>
  <script>
    try {
      if (!window.pdfjsLib) throw new Error('PDF_JS_UNAVAILABLE');
      render().catch((error) => report(describeError(error)));
    } catch (error) {
      report(describeError(error));
    }
  </script>
</body>
</html>`;
}

type ViewerResource = {
  pdfDataUrl: string;
  review: ApiLoanApplicationReview;
  viewerScript: string;
  workerScript: string;
};

export function LoanContractViewerScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();
  const { loanId, role, final } = useLocalSearchParams<{ loanId?: string; role?: string; final?: string }>();
  const isInvestor = role === 'investor';
  const isFinal = final === 'true';
  const [viewerError, setViewerError] = useState(false);
  const resource = useFinanceResource<ViewerResource>(
    useCallback(async () => {
      if (!loanId) return Promise.reject(new Error('Missing loan ID'));
      const review = isFinal
        ? ({
            contract: isInvestor
              ? await financeApi.investorFinalContract(loanId)
              : await financeApi.finalContract(loanId),
          } as unknown as ApiLoanApplicationReview)
        : isInvestor
          ? await financeApi.investorLoanApplicationReview(loanId)
          : await financeApi.loanApplicationReview(loanId);
      const contract = review.contract;
      console.info('[loan-contract-viewer] contract metadata', {
        contractId: contract.id,
        contractVersion: contract.version,
        hasPresignedUrl: Boolean(contract.documentUrl),
        loanId,
      });
      const response = isFinal
        ? isInvestor
          ? await financeApi.investorFinalContractContent(loanId)
          : await financeApi.finalContractContent(loanId)
        : isInvestor
          ? await financeApi.investorLoanApplicationContractContent(loanId)
          : await financeApi.loanApplicationContractContent(loanId);
      console.info('[loan-contract-viewer] contract content response', {
        contractId: contract.id,
        contractVersion: contract.version,
        loanId,
        status: response.status,
      });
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
      return {
        pdfDataUrl: bufferToDataUrl(await response.arrayBuffer(), 'application/pdf'),
        review,
        viewerScript,
        workerScript,
      };
    }, [loanId, isInvestor, isFinal]),
  );

  const retry = () => {
    setViewerError(false);
    resource.reload();
  };

  if (resource.loading) {
    return (
      <View style={{ backgroundColor: theme.background, flex: 1 }}>
        <StatusBar style="light" />
        <GradientHeader
          onBack={() => router.back()}
          subtitle={t('finance.loanApplicationReview.subtitle')}
          title={t('finance.loanApplicationReview.loanContract')}
        />
        <LoadingState label={t('common.loading')} />
      </View>
    );
  }

  const review = resource.data?.review;
  const contract = review?.contract;
  if (resource.error || !review || !contract || !resource.data?.pdfDataUrl || viewerError) {
    return (
      <View style={{ backgroundColor: theme.background, flex: 1 }}>
        <StatusBar style="light" />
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
      <StatusBar style="light" />
      <GradientHeader
        onBack={() => router.back()}
        subtitle={fillTemplate(t('finance.loanApplicationReview.contractVersion'), contract.version)}
        title={t('finance.loanApplicationReview.loanContract')}
      />
      <WebView
        allowsBackForwardNavigationGestures
        domStorageEnabled
        javaScriptEnabled
        onError={(event) => {
          console.warn('[loan-contract-viewer] webview error', {
            description: event.nativeEvent.description,
            domain: event.nativeEvent.domain,
            host: safeHost(event.nativeEvent.url),
          });
          setViewerError(true);
        }}
        onHttpError={({ nativeEvent }) => {
          console.warn('[loan-contract-viewer] webview http error', {
            host: safeHost(nativeEvent.url),
            status: nativeEvent.statusCode,
          });
          if (nativeEvent.statusCode >= 400) setViewerError(true);
        }}
        onLoadEnd={(event) => console.info('[loan-contract-viewer] webview load end', { host: safeHost(event.nativeEvent.url) })}
        onLoadStart={(event) => console.info('[loan-contract-viewer] webview load start', { host: safeHost(event.nativeEvent.url) })}
        onMessage={(event) => {
          try {
            const message = JSON.parse(event.nativeEvent.data) as { message?: string; type?: string };
            if (message.type === 'error') {
              console.warn('[loan-contract-viewer] pdf renderer error', { message: message.message ?? 'UNKNOWN' });
              setViewerError(true);
            }
          } catch {
            setViewerError(true);
          }
        }}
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
