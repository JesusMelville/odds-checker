/**
 * Alert Notifier for Odds Checker
 * Supports Discord Webhooks (Rich Embeds) and Telegram Bot
 */

const https = require('https');
const http = require('http');

class AlertNotifier {
  constructor() {
    this.enabled = process.env.ALERTS_ENABLED === 'true';
    this.discordWebhookUrl = process.env.DISCORD_WEBHOOK_URL || null;
    this.telegramBotToken = process.env.TELEGRAM_BOT_TOKEN || null;
    this.telegramChatId = process.env.TELEGRAM_CHAT_ID || null;
    this.minRoi = parseFloat(process.env.ALERT_MIN_ROI || '1.5');
    
    // Cooldown map: pair_key -> timestamp
    this.sentAlerts = new Map();
    this.cooldownMs = 10 * 60 * 1000; // 10 minutes per surebet
  }

  toggle() {
    this.enabled = !this.enabled;
    console.log(`[AlertNotifier] Alertas ${this.enabled ? 'ACTIVADAS' : 'PAUSADAS'}`);
    return this.enabled;
  }

  setEnabled(state) {
    this.enabled = !!state;
    console.log(`[AlertNotifier] Alertas ${this.enabled ? 'ACTIVADAS' : 'PAUSADAS'}`);
    return this.enabled;
  }

  getStatus() {
    return {
      enabled: this.enabled,
      minRoi: this.minRoi,
      hasDiscord: !!this.discordWebhookUrl,
      hasTelegram: !!(this.telegramBotToken && this.telegramChatId)
    };
  }

  /**
   * Main entry point to evaluate and send alerts for a surebet
   */
  async notify(surebet) {
    if (!this.enabled) return;
    if (!surebet || !surebet.es_surebet) return;
    if (surebet.roi_porcentaje < this.minRoi) return;
    if (surebet.riesgo_void) return; // Skip probable bookmaker error voids

    const pairKey = surebet.pair_key || `${surebet.evento}__${surebet.mercado}`;
    const now = Date.now();
    
    // Check cooldown
    if (this.sentAlerts.has(pairKey)) {
      if (now - this.sentAlerts.get(pairKey) < this.cooldownMs) {
        return;
      }
    }
    this.sentAlerts.set(pairKey, now);

    // Clean old cooldown entries
    if (this.sentAlerts.size > 500) {
      for (const [k, ts] of this.sentAlerts.entries()) {
        if (now - ts > this.cooldownMs) this.sentAlerts.delete(k);
      }
    }

    // Send to Discord
    if (this.discordWebhookUrl) {
      await this._sendDiscordEmbed(surebet).catch(err => {
        console.error('[AlertNotifier] Error sending Discord alert:', err.message);
      });
    }

    // Send to Telegram
    if (this.telegramBotToken && this.telegramChatId) {
      await this._sendTelegramMessage(surebet).catch(err => {
        console.error('[AlertNotifier] Error sending Telegram alert:', err.message);
      });
    }
  }

  /**
   * Format and send a Discord Rich Embed via Webhook
   */
  async _sendDiscordEmbed(sb) {
    const is3Way = !!sb.casa_c;
    const roi = sb.roi_porcentaje.toFixed(2);
    
    // Color: Green for ROI >= 3%, Golden/Yellow for 1.5 - 3%
    const color = sb.roi_porcentaje >= 3.0 ? 0x10B981 : 0xF59E0B;

    let description = `**Mercado:** ${sb.mercado}\n`;
    description += `**ROI:** \`+${roi}%\` | **Suma Inversas:** \`${sb.suma_inversas}\`\n\n`;

    description += `🔹 **${sb.casa_a}**: \`${sb.cuota_a}\` — *${sb.seleccion_a}* (Stake: **$${sb.stake_a || '-'}**)\n`;
    description += `🔹 **${sb.casa_b}**: \`${sb.cuota_b}\` — *${sb.seleccion_b}* (Stake: **$${sb.stake_b || '-'}**)\n`;
    if (is3Way) {
      description += `🔹 **${sb.casa_c}**: \`${sb.cuota_c}\` — *${sb.seleccion_c}* (Stake: **$${sb.stake_c || '-'}**)\n`;
    }

    const payload = {
      embeds: [
        {
          title: `🎯 ¡SUREBET DETECTADA! +${roi}% ROI`,
          description: `### ⚽ ${sb.evento}\n\n${description}`,
          color: color,
          fields: [
            {
              name: "Estado",
              value: sb.es_pre_live ? "🟢 Pre-Partido" : "🔴 En Vivo",
              inline: true
            },
            {
              name: "Tipo",
              value: is3Way ? "3-Vías (1X2)" : "2-Vías",
              inline: true
            }
          ],
          footer: {
            text: "Odds Checker System • Arbitraje en Tiempo Real"
          },
          timestamp: new Date().toISOString()
        }
      ]
    };

    if (process.env.DISCORD_BOT_NAME) {
      payload.username = process.env.DISCORD_BOT_NAME;
    }
    if (process.env.DISCORD_AVATAR_URL) {
      payload.avatar_url = process.env.DISCORD_AVATAR_URL;
    }

    return this._httpPostJson(this.discordWebhookUrl, payload);
  }

  /**
   * Format and send a Telegram message
   */
  async _sendTelegramMessage(sb) {
    const is3Way = !!sb.casa_c;
    const roi = sb.roi_porcentaje.toFixed(2);
    
    let text = `🎯 <b>¡SUREBET DETECTADA! +${roi}% ROI</b>\n\n`;
    text += `⚽ <b>${sb.evento}</b>\n`;
    text += `📊 Mercado: <code>${sb.mercado}</code>\n\n`;
    text += `🔹 <b>${sb.casa_a}</b>: <code>${sb.cuota_a}</code> (${sb.seleccion_a})\n`;
    text += `🔹 <b>${sb.casa_b}</b>: <code>${sb.cuota_b}</code> (${sb.seleccion_b})\n`;
    if (is3Way) {
      text += `🔹 <b>${sb.casa_c}</b>: <code>${sb.cuota_c}</code> (${sb.seleccion_c})\n`;
    }
    text += `\n💵 Suma: <code>${sb.suma_inversas}</code> | ${sb.es_pre_live ? '🟢 Pre-Partido' : '🔴 En Vivo'}`;

    const url = `https://api.telegram.org/bot${this.telegramBotToken}/sendMessage`;
    const payload = {
      chat_id: this.telegramChatId,
      text: text,
      parse_mode: 'HTML'
    };

    return this._httpPostJson(url, payload);
  }

  _httpPostJson(urlStr, data) {
    return new Promise((resolve, reject) => {
      try {
        const url = new URL(urlStr);
        const body = JSON.stringify(data);
        const options = {
          hostname: url.hostname,
          port: url.port || (url.protocol === 'https:' ? 443 : 80),
          path: url.pathname + url.search,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
            'User-Agent': 'OddsChecker-Notifier/1.0'
          },
          timeout: 5000
        };

        const req = (url.protocol === 'https:' ? https : http).request(options, (res) => {
          let resData = '';
          res.on('data', chunk => resData += chunk);
          res.on('end', () => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(resData);
            } else {
              reject(new Error(`HTTP ${res.statusCode}: ${resData}`));
            }
          });
        });

        req.on('error', reject);
        req.on('timeout', () => {
          req.destroy();
          reject(new Error('Request timeout'));
        });

        req.write(body);
        req.end();
      } catch (err) {
        reject(err);
      }
    });
  }
}

const notifier = new AlertNotifier();
module.exports = notifier;
