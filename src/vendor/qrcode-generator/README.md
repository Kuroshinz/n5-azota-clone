# Vendored QR encoder

Upstream: [qrcode-generator js2.0.4](https://github.com/kazuhikoarase/qrcode-generator/tree/83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8/js/dist), Kazuhiko Arase, MIT.

- qrcode.mjs: exact upstream Git blob 444522524987df3a4e37c2a5150dc5c8a052bd44.
- LICENSE: exact upstream Git blob 150770c0fc2994865ccdbef6662735cc083e780d.
- qrcode.d.mts: minimal locally written declaration of the API used by Zenox.
- No network calls, no runtime install, no changes to the upstream encoder. Only share URLs (ASCII after URL normalization) are encoded.
