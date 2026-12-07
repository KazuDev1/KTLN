const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const NETWORK_SECURITY_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="true">172.16.130.32</domain>
  </domain-config>
</network-security-config>
`;

function withAndroidCleartext(config, { enabled = true } = {}) {
  config = withAndroidManifest(config, (mod) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);

    app.$ = app.$ || {};
    app.$['android:usesCleartextTraffic'] = String(enabled);
    app.$['android:networkSecurityConfig'] = '@xml/network_security_config';

    const replaceValue = app.$['tools:replace'];
    const required = ['android:usesCleartextTraffic', 'android:networkSecurityConfig'];

    if (!replaceValue) {
      app.$['tools:replace'] = required.join(',');
    } else {
      const current = replaceValue.split(',').map((item) => item.trim()).filter(Boolean);
      for (const item of required) {
        if (!current.includes(item)) current.push(item);
      }
      app.$['tools:replace'] = current.join(',');
    }

    return mod;
  });

  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const xmlDir = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
      fs.mkdirSync(xmlDir, { recursive: true });
      const xml = enabled
        ? NETWORK_SECURITY_XML
        : NETWORK_SECURITY_XML.replace(/  <domain-config[\s\S]*?<\/domain-config>\n/, '');
      fs.writeFileSync(path.join(xmlDir, 'network_security_config.xml'), xml, 'utf8');
      return mod;
    },
  ]);

  return config;
}

module.exports = withAndroidCleartext;
