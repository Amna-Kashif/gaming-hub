import 'dart:async';

import 'package:socket_io_client/socket_io_client.dart' as io;

import 'config.dart';
import 'models/json.dart';

/// Ack returned by every client → server event: `{ ok, data? } | { ok: false, error, code, data? }`.
class Ack {
  final bool ok;
  final String? error;
  final String? code;
  final dynamic data;
  const Ack({required this.ok, this.error, this.code, this.data});

  factory Ack.parse(dynamic raw) {
    // socket_io_client may hand the ack arguments over as a list.
    if (raw is List && raw.isNotEmpty) raw = raw.first;
    final j = asJson(raw);
    return Ack(ok: j['ok'] == true, error: asStringOrNull(j['error']), code: asStringOrNull(j['code']), data: j['data']);
  }

  const Ack.failure(String message, [this.code = 'OFFLINE'])
      : ok = false,
        error = message,
        data = null;

  String get message => error ?? 'Something went wrong';
}

class SocketEvent {
  final String name;
  final Json data;
  const SocketEvent(this.name, this.data);
}

enum SocketStatus { idle, connecting, connected, reconnecting }

/// Owns the single Socket.IO connection. No widget touches this directly.
class SocketService {
  SocketService({String? url}) : url = url ?? AppConfig.socketUrl;

  final String url;
  io.Socket? _socket;
  bool _everConnected = false;

  final _events = StreamController<SocketEvent>.broadcast();
  final _status = StreamController<SocketStatus>.broadcast();
  SocketStatus status = SocketStatus.idle;

  /// Every server → client event.
  Stream<SocketEvent> get events => _events.stream;
  Stream<SocketStatus> get statusChanges => _status.stream;
  bool get isConnected => status == SocketStatus.connected;

  /// Called when the handshake is rejected with `UNAUTHENTICATED`.
  void Function()? onUnauthenticated;

  /// Updates the connection status. Public so a test double can subclass this service.
  void setStatus(SocketStatus s) {
    if (status == s) return;
    status = s;
    if (!_status.isClosed) _status.add(s);
  }

  /// Publishes a server event to listeners. Public so a test double can feed events.
  void addEvent(String name, Json data) {
    if (!_events.isClosed) _events.add(SocketEvent(name, data));
  }

  void connect(String token) {
    disconnect();
    _everConnected = false;
    setStatus(SocketStatus.connecting);
    final socket = io.io(
      url,
      io.OptionBuilder()
          .setTransports(['websocket'])
          .disableAutoConnect()
          .enableForceNew()
          .enableReconnection()
          .setReconnectionDelay(800)
          .setReconnectionDelayMax(5000)
          .setAuth({'token': token})
          .build(),
    );
    _socket = socket;
    socket.onConnect((_) {
      if (_socket != socket) return;
      _everConnected = true;
      setStatus(SocketStatus.connected);
    });
    socket.onDisconnect((_) {
      if (_socket != socket) return;
      setStatus(SocketStatus.reconnecting);
    });
    socket.onConnectError((err) {
      if (_socket != socket) return;
      if (err.toString().contains('UNAUTHENTICATED')) {
        onUnauthenticated?.call();
        return;
      }
      setStatus(_everConnected ? SocketStatus.reconnecting : SocketStatus.connecting);
    });
    socket.onAny((event, data) {
      if (_socket == socket) addEvent(event, asJson(data));
    });
    socket.connect();
  }

  void disconnect() {
    final s = _socket;
    _socket = null;
    if (s != null) {
      s.dispose();
    }
    setStatus(SocketStatus.idle);
  }

  /// Emits [event] and resolves with the server ack (or a failure ack when offline / timed out).
  Future<Ack> emit(String event, [Json payload = const {}]) {
    final s = _socket;
    if (s == null || !s.connected) {
      return Future.value(const Ack.failure('You are offline. Reconnecting…'));
    }
    final done = Completer<Ack>();
    s.emitWithAck(event, payload, ack: (dynamic res) {
      if (!done.isCompleted) done.complete(Ack.parse(res));
    });
    return done.future.timeout(const Duration(seconds: 10), onTimeout: () => const Ack.failure('The server did not respond in time.', 'TIMEOUT'));
  }

  void dispose() {
    disconnect();
    _events.close();
    _status.close();
  }
}
