package main

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"
)

// Тексты бота на двух языках, как в терминале.
var texts = map[string]map[string]string{
	"ru": {
		"up":             "🔔 %s: цена поднялась до %s (сейчас %s)",
		"down":           "🔔 %s: цена опустилась до %s (сейчас %s)",
		"hist":           "⏱ Пересечение было в %s UTC — сервер или связь с биржей были недоступны.",
		"linked":         "✅ Готово: оповещения из терминала будут приходить сюда, даже когда терминал закрыт.\n\nКоманды: /list — активные оповещения, /stop — отключить.",
		"link_bad":       "Ссылка устарела. Откройте в терминале вкладку «Оповещения» → Telegram и нажмите «Подключить» ещё раз.",
		"full":           "Сервер уведомлений сейчас переполнен, подключить не получилось. Попробуйте позже.",
		"hello":          "Это бот уведомлений о цене. Подключается из терминала: вкладка «Оповещения» → Telegram → «Подключить».",
		"help":           "/list — активные оповещения\n/stop — отключить уведомления на всех устройствах",
		"none":           "Активных оповещений нет.",
		"list":           "Активные оповещения (%d):",
		"stopped":        "Уведомления отключены. Подключить снова можно в терминале.",
		"not_linked":     "Уведомления не подключены.",
		"unlinked":       "Устройство отключено от уведомлений.",
		"test":           "✅ Проверка: уведомления работают.",
		"more":           "…и ещё %d",
		"push_title":     "Оповещение о цене",
		"linked_journal": "✅ Готово: журнал сделок подключён к этому чату. Сюда придут сообщения об оплате и о проблемах с ключами.\n\nКоманды: /journal — подписка и счета, /pay — оплатить.",
		"help_journal":   "/journal — сбор сделок для журнала: подписка и счета\n/pay — оплатить подписку",
		"j_off":          "Сбор сделок для журнала на этом сервере не включён.",
		"j_invoice":      "Журнал сделок tvx: сбор сделок на сервере, %d дней, до %d счетов",
		"j_pay":          "Сбор сделок для журнала: %s $ за %d дней, до %d счетов. Оплата криптовалютой в Crypto Bot:\n%s\n\nСчёт действует час. Подписка включится сама через несколько секунд после оплаты.",
		"j_pay_fail":     "Не получилось выставить счёт. Попробуйте чуть позже.",
		"j_paid":         "✅ Оплата получена. Сбор сделок для журнала оплачен до %s.",
		"j_soon":         "⏳ Подписка на сбор сделок для журнала заканчивается %s. Продлить: /pay",
		"j_expired":      "Подписка на сбор сделок закончилась — новые сделки больше не загружаются. Уже собранное хранится ещё %d дней. Продлить: /pay",
		"j_wipe_soon":    "Через три дня ключи и собранная история сделок будут удалены с сервера: подписка давно закончилась. Продлить: /pay",
		"j_wiped":        "Ключи и собранная история сделок удалены с сервера: подписка давно закончилась. Сделки, которые журнал уже забрал, остались на ваших устройствах.",
		"j_key_bad":      "⚠️ Биржа больше не принимает ключ счёта %s: он удалён, истёк или привязан к другому IP-адресу. Сделки этого счёта не обновляются — добавьте новый ключ в журнале.",
		"j_key_exp":      "⏳ Ключ счёта %s перестанет действовать %s. Создайте новый ключ и добавьте его в журнале (ключи с привязкой к IP-адресу бессрочные).",
		"j_st_free":      "Сбор сделок для журнала: доступ открыт, платить не нужно.",
		"j_st_active":    "Сбор сделок для журнала оплачен до %s.",
		"j_st_expired":   "Подписка на сбор сделок закончилась %s.",
		"j_st_none":      "Сбор сделок для журнала: %s $ за %d дней, до %d счетов.",
		"j_st_accounts":  "Счетов подключено: %d из %d. Счета добавляются в журнале, на вкладке «Счета».",
		"j_st_pay":       "Оплатить или продлить: /pay",
	},
	"en": {
		"up":             "🔔 %s: price rose to %s (now %s)",
		"down":           "🔔 %s: price fell to %s (now %s)",
		"hist":           "⏱ The cross happened at %s UTC while the server or the exchange connection was down.",
		"linked":         "✅ Done: alerts from the terminal will arrive here even when the terminal is closed.\n\nCommands: /list shows active alerts, /stop turns notifications off.",
		"link_bad":       "This link has expired. In the terminal open Alerts → Telegram and press Connect again.",
		"full":           "The notification server is full right now. Please try again later.",
		"hello":          "This is a price alert bot. Connect it from the terminal: Alerts tab → Telegram → Connect.",
		"help":           "/list shows active alerts\n/stop turns notifications off on all devices",
		"none":           "No active alerts.",
		"list":           "Active alerts (%d):",
		"stopped":        "Notifications are off. You can connect again from the terminal.",
		"not_linked":     "Notifications are not connected.",
		"unlinked":       "This device is disconnected from notifications.",
		"test":           "✅ Test: notifications work.",
		"more":           "…and %d more",
		"push_title":     "Price alert",
		"linked_journal": "✅ Done: the trade journal is connected to this chat. Payment confirmations and key problems will be reported here.\n\nCommands: /journal shows the subscription and accounts, /pay pays for it.",
		"help_journal":   "/journal shows trade collection for the journal: subscription and accounts\n/pay pays for the subscription",
		"j_off":          "Trade collection for the journal is not enabled on this server.",
		"j_invoice":      "tvx trade journal: server-side trade collection, %d days, up to %d accounts",
		"j_pay":          "Trade collection for the journal: $%s for %d days, up to %d accounts. Pay with crypto in Crypto Bot:\n%s\n\nThe invoice is valid for an hour. The subscription turns on by itself a few seconds after payment.",
		"j_pay_fail":     "Could not create an invoice. Please try again a little later.",
		"j_paid":         "✅ Payment received. Trade collection for the journal is paid until %s.",
		"j_soon":         "⏳ Your trade collection subscription ends on %s. Renew: /pay",
		"j_expired":      "Your trade collection subscription has ended, so new trades are no longer loaded. What is already collected is kept for %d more days. Renew: /pay",
		"j_wipe_soon":    "In three days the keys and the collected trade history will be deleted from the server: the subscription ended long ago. Renew: /pay",
		"j_wiped":        "The keys and the collected trade history were deleted from the server: the subscription ended long ago. Trades the journal already fetched stay on your devices.",
		"j_key_bad":      "⚠️ The exchange no longer accepts the key of account %s: it was deleted, expired, or is bound to another IP address. This account is not updating. Add a new key in the journal.",
		"j_key_exp":      "⏳ The key of account %s stops working on %s. Create a new key and add it in the journal (keys bound to an IP address do not expire).",
		"j_st_free":      "Trade collection for the journal: access is open, no payment needed.",
		"j_st_active":    "Trade collection for the journal is paid until %s.",
		"j_st_expired":   "Your trade collection subscription ended on %s.",
		"j_st_none":      "Trade collection for the journal: $%s for %d days, up to %d accounts.",
		"j_st_accounts":  "Accounts connected: %d of %d. Accounts are added in the journal, on the Accounts tab.",
		"j_st_pay":       "Pay or renew: /pay",
	},
}

func lang(l string) string {
	if strings.HasPrefix(strings.ToLower(l), "ru") {
		return "ru"
	}
	return "en"
}

func tr(l, key string, args ...any) string {
	s := texts[lang(l)][key]
	if len(args) == 0 {
		return s
	}
	return fmt.Sprintf(s, args...)
}

var venueNames = map[string]map[string]string{
	"ru": {"binance:spot": "Binance Спот", "binance:futures": "Binance Фьючерсы", "bybit:spot": "Bybit Спот", "bybit:futures": "Bybit Фьючерсы"},
	"en": {"binance:spot": "Binance Spot", "binance:futures": "Binance Futures", "bybit:spot": "Bybit Spot", "bybit:futures": "Bybit Futures"},
}

func title(l string, k SymKey) string {
	return k.Symbol + " · " + venueNames[lang(l)][k.Venue.String()]
}

// fmtNum — цена с разбивкой на разряды: 100 012.5, 0.00001234.
func fmtNum(v float64) string {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return "—"
	}
	var s string
	switch a := math.Abs(v); {
	case a >= 1000:
		s = strconv.FormatFloat(v, 'f', 2, 64)
	case a >= 1:
		s = strconv.FormatFloat(v, 'f', 4, 64)
	case a == 0:
		return "0"
	default:
		// 6 значащих цифр
		d := 5 - int(math.Floor(math.Log10(a)))
		s = strconv.FormatFloat(v, 'f', d, 64)
	}
	if strings.Contains(s, ".") {
		s = strings.TrimRight(strings.TrimRight(s, "0"), ".")
	}
	neg := strings.HasPrefix(s, "-")
	s = strings.TrimPrefix(s, "-")
	intPart, frac, _ := strings.Cut(s, ".")
	var b strings.Builder
	for i, r := range intPart {
		if i > 0 && (len(intPart)-i)%3 == 0 {
			b.WriteRune(' ')
		}
		b.WriteRune(r)
	}
	out := b.String()
	if frac != "" {
		out += "." + frac
	}
	if neg {
		out = "-" + out
	}
	return out
}

// fmtPrice — уровень оповещения: как его задал пользователь, без округления.
func fmtPrice(v float64) string {
	s := strconv.FormatFloat(v, 'f', -1, 64)
	intPart, frac, _ := strings.Cut(s, ".")
	if len(intPart) > 3 {
		var b strings.Builder
		for i, r := range intPart {
			if i > 0 && (len(intPart)-i)%3 == 0 {
				b.WriteRune(' ')
			}
			b.WriteRune(r)
		}
		intPart = b.String()
	}
	if frac != "" {
		return intPart + "." + frac
	}
	return intPart
}

func alertText(l string, a *Alert, last float64, histAt int64) string {
	s := tr(l, a.Dir, title(l, a.SymKey), fmtPrice(a.Price), fmtNum(last))
	if histAt > 0 {
		s += "\n" + tr(l, "hist", time.UnixMilli(histAt).UTC().Format("02.01 15:04"))
	}
	return s
}
