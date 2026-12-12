import 'package:flutter_test/flutter_test.dart';
import 'package:mig33_app/widgets/flappy_game.dart';

String _fmt(List<double> v) => v.map((e) => e.toStringAsFixed(4)).join(',');

void main() {
  // Expected values come from the web generator (public/js/flappy-game.js) — both must agree
  // or players on different devices would fly different pipes.
  test('Flappy course matches the web generator', () {
    expect(_fmt(Flappy.course(123456789, 5)), '144.1814,275.9976,319.0000,236.7261,181.5862');
    expect(_fmt(Flappy.course(4000000000, 5)), '265.7339,280.0684,319.0000,319.0000,231.9530');
  });
}
