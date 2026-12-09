module.exports = ({ config }) => {
  if (process.env.EAS_BUILD_PROFILE !== 'production') return config;

  const value = process.env.EXPO_PUBLIC_API_BASE_URL;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Set EXPO_PUBLIC_API_BASE_URL to the production HTTPS API URL.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('The production API URL must be an HTTPS base URL.');
  }

  return {
    ...config,
    extra: { ...config.extra, requireHttpsApi: true },
    plugins: config.plugins.map((plugin) => plugin === './plugins/with-android-cleartext'
      ? [plugin, { enabled: false }]
      : plugin),
  };
};
