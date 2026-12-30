// The list of sites Firefox may contact. Firefox itself enforces it through a proxy rule (PAC),
// because that also covers redirects, new tabs, workers and WebSockets.

const DEAD_PROXY = 'PROXY 127.0.0.1:1';
export const BLOCKED = 'NS_ERROR_PROXY_CONNECTION_REFUSED';

/** "localhost:3000, *.example.com" -> rules. A mistake must stop us, not open everything. */
export function parseSites(text) {
  const entries = (text ?? '').split(/[\s,]+/).filter(Boolean);
  const rules = entries.map((entry) => {
    const m = entry.match(/^(\*\.)?(\[[0-9a-f:.]+\]|[^*:/?#@[\]\\%]+)(?::(\d{1,5}))?$/i);
    let host;
    try {
      host = new URL(`http://${m[2]}/`).hostname; // lower case and punycode, as Firefox compares it
    } catch {
      throw new Error(`"${entry}" is not a valid allowed site. Write host names such as localhost, localhost:3000, example.com or *.example.com, without https:// or a path.`);
    }
    return { host, sub: !!m[1], port: m[3] ? String(+m[3]) : null };
  });
  return rules.length ? rules : null;
}

/** Also runs inside Firefox's proxy rule, so it must not use anything from outside. */
export function siteAllowed(rules, url, host) {
  const name = host.toLowerCase().replace(/^\[|\]$/g, '');
  const port = /^\w+:\/\/[^/]*:(\d+)(\/|$)/.exec(url)?.[1] ?? (/^(https|wss):/.test(url) ? '443' : '80');
  return rules.some((r) => {
    const want = r.host.replace(/^\[|\]$/g, '');
    return (!r.port || r.port === port) && (r.sub ? name.endsWith(`.${want}`) : name === want);
  });
}

/** True for addresses the list has nothing to say about, such as about:blank. */
export function urlAllowed(rules, href) {
  const u = new URL(href);
  return !rules || !/^(https?|wss?):$/.test(u.protocol) || siteAllowed(rules, `${u.protocol}//${u.host}/`, u.hostname);
}

export const blockedMessage = (href) =>
  `${new URL(href).host} is not on the list of allowed sites. Only the user can change that, in the plugin's "Allowed sites" option or FIREFOX_CONTROL_SITES.`;

export function sitePrefs(rules) {
  const pac = `const rules = ${JSON.stringify(rules)};\n${siteAllowed}\nfunction FindProxyForURL(url, host) { return siteAllowed(rules, url, host) ? 'DIRECT' : '${DEAD_PROXY}'; }`;
  return {
    'network.proxy.type': 2,
    'network.proxy.autoconfig_url': `data:application/x-ns-proxy-autoconfig,${encodeURIComponent(pac)}`,
    'network.proxy.allow_hijacking_localhost': true, // otherwise localhost skips the rule
    'network.proxy.no_proxies_on': '',
    'network.proxy.failover_direct': false,
    'network.dns.disablePrefetch': true,
    // These can connect without asking the proxy rule.
    'media.peerconnection.enabled': false,
    'network.webtransport.enabled': false,
  };
}

/** Hide values in an address that are likely to be secrets. */
export function maskUrl(href) {
  return href
    .replace(/^(\w+:\/\/)[^/?#@]*@/, '$1***@')
    .replace(/#.*$/, '')
    .replace(/([?&;][^=&;]*(?:token|key|secret|passw|pwd|auth|code|session|sid|sig|jwt|credential|assertion|ticket)[^=&;]*=)[^&;]+/gi, '$1***');
}
