import 'package:flutter/foundation.dart';

/// Likes made in this run (post id → mine, total), so a grid already on screen shows what a post page or card did.
final ValueNotifier<Map<int, (bool, int)>> likeUpdates = ValueNotifier(<int, (bool, int)>{});

void noteLike(int id, bool liked, int likes) => likeUpdates.value = {...likeUpdates.value, id: (liked, likes)};

/// A list just fetched from the server is newer than anything remembered for its posts.
void forgetLikes(Iterable<int> ids) {
  final drop = ids.toSet();
  if (likeUpdates.value.keys.any(drop.contains)) {
    likeUpdates.value = {
      for (final e in likeUpdates.value.entries)
        if (!drop.contains(e.key)) e.key: e.value,
    };
  }
}
