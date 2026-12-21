import 'package:flutter_test/flutter_test.dart';
import 'package:mig33_app/core/models.dart';
import 'package:mig33_app/screens/discover_screen.dart';
import 'package:mig33_app/widgets/place_picker.dart';

void main() {
  test('post JSON keeps title, tags, place and save state', () {
    final it = MigBuzzItem.fromJson({'id': 5, 'kind': 'post', 'actorName': 'a', 'headline': 'h', 'title': 'Momo trip', 'place': 'Pokhara', 'tags': ['food', 'नेपाल'], 'saves': 3, 'savedByMe': true, 'coverIndex': 1});
    expect(it.title, 'Momo trip');
    expect(it.tags, ['food', 'नेपाल']);
    expect(it.saves, 3);
    expect(it.copyWith(savedByMe: false, saves: 2).saves, 2);
    expect(it.copyWith(savedByMe: false).savedByMe, false);
  });
  test('older posts without the new fields still parse', () {
    final it = MigBuzzItem.fromJson({'id': 1, 'actorName': 'a', 'headline': 'h'});
    expect(it.tags, isEmpty);
    expect(it.savedByMe, false);
    expect(it.title, '');
  });
  test('grid splits into two balanced columns', () {
    final notes = [for (var i = 0; i < 6; i++) GridNote.fromJson({'id': i, 'cover': '/x.jpg', 'ratio': i.isEven ? 0.6 : 1.6, 'likes': 0})];
    final cols = splitColumns(notes);
    expect(cols[0].length + cols[1].length, 6);
    expect((cols[0].length - cols[1].length).abs() <= 2, true);
  });
  test('check-in place parses on a post and on a picker row', () {
    final it = MigBuzzItem.fromJson({'id': 2, 'actorName': 'a', 'headline': 'h', 'place': 'Momo Hut', 'placeId': 7, 'placeInfo': {'id': 7, 'name': 'Momo Hut', 'category': {'icon': '🍽️', 'label': 'Restaurant'}}});
    expect(it.placeId, 7);
    expect(it.placeIcon, '🍽️');
    expect(MigBuzzItem.fromJson({'id': 3, 'actorName': 'a', 'headline': 'h'}).placeId, isNull);
    final c = PlaceChoice.fromJson({'id': 7, 'name': 'Momo Hut', 'category': {'icon': '🍽️', 'label': 'Restaurant'}, 'address': '12 Thamel Marg', 'distance': 80});
    expect(c.label, 'Restaurant');
    expect(c.distance, 80);
  });
}
