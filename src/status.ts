const STATUS_PHRASES: Record<number, string> = {
	400: "Bad Request",
	401: "Unauthorized",
	402: "Payment Required",
	403: "Forbidden",
	404: "Not Found",
	405: "Method Not Allowed",
	406: "Not Acceptable",
	407: "Proxy Authentication Required",
	408: "Request Timeout",
	409: "Conflict",
	410: "Gone",
	411: "Length Required",
	412: "Precondition Failed",
	413: "Content Too Large",
	414: "URI Too Long",
	415: "Unsupported Media Type",
	416: "Range Not Satisfiable",
	417: "Expectation Failed",
	418: "I'm a Teapot",
	421: "Misdirected Request",
	422: "Unprocessable Content",
	423: "Locked",
	424: "Failed Dependency",
	425: "Too Early",
	426: "Upgrade Required",
	428: "Precondition Required",
	429: "Too Many Requests",
	431: "Request Header Fields Too Large",
	451: "Unavailable For Legal Reasons",
	500: "Internal Server Error",
	501: "Not Implemented",
	502: "Bad Gateway",
	503: "Service Unavailable",
	504: "Gateway Timeout",
	505: "HTTP Version Not Supported",
	506: "Variant Also Negotiates",
	507: "Insufficient Storage",
	508: "Loop Detected",
	510: "Not Extended",
	511: "Network Authentication Required",
};

const STATUS_SLUGS: Record<number, string> = Object.fromEntries(
	Object.entries(STATUS_PHRASES).map(([code, phrase]) => [
		Number(code),
		phrase
			.toLowerCase()
			.replaceAll("'", "")
			// No phrase has two separators in a row or one at either end; tests check every slug.
			.replace(/[^a-z0-9]/g, "-"),
	]),
);

/** Look up the standard HTTP reason phrase for a status code (e.g. 404 → `"Not Found"`). */
export function statusToPhrase(status: number): string | undefined {
	return STATUS_PHRASES[status];
}

/** Look up a URL-safe slug for a status code (e.g. 404 → `"not-found"`). Used by the `typePrefix` handler option. */
export function statusToSlug(status: number): string | undefined {
	return STATUS_SLUGS[status];
}
