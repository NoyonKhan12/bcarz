import 'dart:async';

/// Debouncer for the reverse-geocode lookups (160ms like the web).
class Debouncer {
  Debouncer({this.milliseconds = 300});
  final int milliseconds;
  Timer? _timer;

  void run(void Function() action) {
    _timer?.cancel();
    _timer = Timer(Duration(milliseconds: milliseconds), action);
  }

  void dispose() {
    _timer?.cancel();
    _timer = null;
  }
}
