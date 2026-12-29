/// Defensive JSON helpers: the server is trusted, but a client must never crash on a missing field.
library;

typedef Json = Map<String, dynamic>;

Json asJson(dynamic v) => v is Map ? v.map((k, val) => MapEntry(k.toString(), val)) : <String, dynamic>{};
List<dynamic> asList(dynamic v) => v is List ? v : const [];
int asInt(dynamic v, [int fallback = 0]) => v is num ? v.toInt() : (v is String ? int.tryParse(v) ?? fallback : fallback);
int? asIntOrNull(dynamic v) => v is num ? v.toInt() : null;
String asString(dynamic v, [String fallback = '']) => v == null ? fallback : v.toString();
String? asStringOrNull(dynamic v) => v?.toString();
bool asBool(dynamic v, [bool fallback = false]) => v is bool ? v : fallback;
DateTime? asDate(dynamic v) => v is String ? DateTime.tryParse(v) : (v is num ? DateTime.fromMillisecondsSinceEpoch(v.toInt()) : null);
List<Json> asJsonList(dynamic v) => asList(v).map(asJson).toList();
List<int> asIntList(dynamic v) => asList(v).map((e) => asInt(e)).toList();
