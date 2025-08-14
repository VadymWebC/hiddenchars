#!/usr/bin/env node
/* eslint-disable no-control-regex */
const fs = require("fs")
const path = require("path")

// ---------- CLI parsing ----------
const args = process.argv.slice(2)
const mode = args.find(a => a === "--check" || a === "--show")
let fileArg = args.find(a => !a.startsWith("--"))
const filePath = path.resolve(process.cwd(), fileArg || "input.txt")

if (!mode) {
	console.error("Usage: node hidden-chars.js --check|--show [file]")
	process.exit(1)
}
if (!fs.existsSync(filePath)) {
	console.error(`File not found: ${filePath}`)
	process.exit(1)
}

// ---------- Hidden char catalog ----------
/**
 * Map известных невидимых/управляющих символов к аббревиатурам.
 * \n и \r НЕ считаем скрытыми (по условию).
 */
const CONTROL_LABELS = new Map([
	[0x00, "NUL"],
	[0x01, "SOI"],
	[0x02, "STX"],
	[0x03, "ETX"],
	[0x04, "EOT"],
	[0x05, "ENQ"],
	[0x06, "ACK"],
	[0x07, "BEL"],
	[0x08, "BS"],
	[0x09, "TAB"],
	[0x0b, "VT"],
	[0x0c, "FF"],
	[0x0e, "SO"],
	[0x0f, "SI"],
	[0x10, "DLE"],
	[0x11, "DC1"],
	[0x12, "DC2"],
	[0x13, "DC3"],
	[0x14, "DC4"],
	[0x15, "NAK"],
	[0x16, "SYN"],
	[0x17, "ETB"],
	[0x18, "CAN"],
	[0x19, "EM"],
	[0x1a, "SUB"],
	[0x1b, "ESC"],
	[0x1c, "FS"],
	[0x1d, "GS"],
	[0x1e, "RS"],
	[0x1f, "US"],
	[0x7f, "DEL"],
	[0x85, "NEL"],

	[0x00ad, "SHY"],
	[0x00a0, "NBSP"],
	[0x1680, "OGSP"], // OGHAM SPACE MARK
	// U+2000..U+200A – разные пробелы
	[0x2000, "ENQU"],
	[0x2001, "EMQU"],
	[0x2002, "ENSP"],
	[0x2003, "EMSP"],
	[0x2004, "3/EM"],
	[0x2005, "4/EM"],
	[0x2006, "6/EM"],
	[0x2007, "FIGSP"],
	[0x2008, "PSP"],
	[0x2009, "THSP"],
	[0x200a, "HSP"],
	[0x200b, "ZWSP"],
	[0x200c, "ZWNJ"],
	[0x200d, "ZWJ"],
	[0x200e, "LRM"],
	[0x200f, "RLM"],
	[0x2028, "LS"],
	[0x2029, "PS"],
	[0x202a, "LRE"],
	[0x202b, "RLE"],
	[0x202c, "PDF"],
	[0x202d, "LRO"],
	[0x202e, "RLO"],
	[0x202f, "NNBSP"],
	[0x205f, "MMSP"],
	[0x2060, "WJ"],
	[0x2066, "LRI"],
	[0x2067, "RLI"],
	[0x2068, "FSI"],
	[0x2069, "PDI"],
	[0x3000, "IDSP"],
	[0x180e, "MVS"],
	[0xfeff, "BOM"],
])

// Быстрая проверка на скрытые: Cc/Cf категории (кроме \n \r) + известные "space-like"
const reHiddenGeneric =
	/[\p{Cc}\p{Cf}\u00A0\u00AD\u1680\u2000-\u200D\u2028-\u202E\u202F\u205F\u2060\u2066-\u2069\u3000\u180E\uFEFF]/u

// ---------- ANSI helpers ----------
const ANSI = {
	reset: "\x1b[0m",
	blueBg: "\x1b[44m",
	white: "\x1b[97m",
	yellow: "\x1b[93m",
}

function isNewlineOrCR(cp) {
	return cp === 0x0a || cp === 0x0d
}

function hiddenLabelForCodePoint(cp) {
	if (isNewlineOrCR(cp)) return null // не считаем скрытым
	if (CONTROL_LABELS.has(cp)) return CONTROL_LABELS.get(cp)
	// если попал под общее правило Cc/Cf и т.п.
	const ch = String.fromCodePoint(cp)
	if (reHiddenGeneric.test(ch))
		return `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`
	return null
}

function* iterateCodePoints(str) {
	// Идём по code points, не ломая суррогаты
	for (const ch of str) {
		yield [ch, ch.codePointAt(0)]
	}
}

// ---------- Core ----------
const content = fs.readFileSync(filePath, "utf8")

if (mode === "--check") {
	let count = 0
	for (const [, cp] of iterateCodePoints(content)) {
		const label = hiddenLabelForCodePoint(cp)
		if (label) count++
	}
	// Только число
	console.log(count)
	process.exit(0)
}

if (mode === "--show") {
	// Сборка строки с подсветкой
	const white = ANSI.white
	const yellow = ANSI.yellow

	let out = ""
	for (const [ch, cp] of iterateCodePoints(content)) {
		const label = hiddenLabelForCodePoint(cp)
		if (label) {
			out += yellow + label + white // скрытый -> аббревиатура жёлтым
		} else {
			out += ch // обычный символ как есть (будет белым)
		}
	}

	// Пейджер
	const rows = Math.max(process.stdout.rows || 24, 5)
	const pageSize = rows - 1
	const lines = out.split("\n") // \n мы не заменяли

	let idx = 0
	const total = lines.length

	function writeChunk(start, count) {
		const slice = lines.slice(start, start + count).join("\n")
		process.stdout.write(ANSI.blueBg + ANSI.white + slice + ANSI.reset)
	}

	function showPrompt(hasMore) {
		const msg = hasMore
			? `\n${ANSI.blueBg}${ANSI.white}[c/SPACE] продолжить  [e] в конец  [z] выход${ANSI.reset}`
			: `\n${ANSI.blueBg}${ANSI.white}╴конец файла╶${ANSI.reset}\n`
		process.stdout.write(msg)
	}

	function onKey(buf) {
		const key = buf.toString("utf8")
		if (key === "z" || key === "Z" || key === "\u0003") {
			// Ctrl+C тоже выходим
			cleanupAndExit()
			return
		}
		if (key === "e" || key === "E") {
			// показать только последний экран и выйти
			process.stdout.write("\n")
			const start = Math.max(0, total - pageSize)
			writeChunk(start, total - start)
			showPrompt(false)
			cleanupAndExit()
			return
		}
		if (key === " " || key === "c" || key === "C") {
			process.stdout.write("\n")
			if (idx >= total) {
				showPrompt(false)
				cleanupAndExit()
				return
			}
			const remaining = total - idx
			const count = Math.min(pageSize, remaining)
			writeChunk(idx, count)
			idx += count
			if (idx >= total) {
				showPrompt(false)
				cleanupAndExit()
			} else {
				showPrompt(true)
			}
		}
	}

	function cleanupAndExit() {
		try {
			process.stdin.setRawMode(false)
		} catch {}
		process.stdin.pause()
		process.stdout.write(ANSI.reset + "\n")
		process.exit(0)
	}

	// Первая страница
	const firstCount = Math.min(pageSize, total)
	writeChunk(0, firstCount)
	idx = firstCount

	if (idx >= total) {
		showPrompt(false)
		cleanupAndExit()
	} else {
		showPrompt(true)
		// raw mode для клавиш управления
		if (process.stdin.isTTY) process.stdin.setRawMode(true)
		process.stdin.resume()
		process.stdin.on("data", onKey)
	}
}
