import 'package:flutter_test/flutter_test.dart';
import 'package:mig33_app/widgets/shared_post.dart';

void main() {
  test('shared post token is found with and without a note', () {
    expect(sharedPostId('[post:42]'), 42);
    expect(sharedPostId('look at this [post:7]'), 7);
    expect(sharedPostId('hello'), isNull);
    expect(sharedPostNote('look at this [post:7]'), 'look at this');
    expect(sharedPostNote('[post:7]'), '');
    expect(sharedPostPreview('[post:7]'), '📰 Shared a post');
  });
}
