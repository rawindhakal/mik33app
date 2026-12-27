class MigUser {
  final int id;
  final String username;
  final String displayName;
  final String email;
  final String bio;
  final Map<String, dynamic> avatar;
  final String role;
  final String roomRole;
  final int level;
  final int xp;
  final int mikCredit;
  final String status;
  final String statusMessage;
  final String gender;
  final String dob;
  final int? age;
  final String country;
  final String locationName;
  final String activeFrame;
  final int giftsReceived;
  final int giftsWorth;
  final int footprints;
  final int loginStreak;
  final bool isBot;
  final bool online;
  final bool hasTransferPin;
  final bool emailVerified;
  final Map<String, dynamic> progress;
  final Map<String, dynamic> unlocks;
  final double? distanceKm;

  const MigUser({
    required this.id,
    required this.username,
    required this.displayName,
    this.email = '',
    this.bio = '',
    this.avatar = const {},
    this.role = 'user',
    this.roomRole = 'member',
    this.level = 1,
    this.xp = 0,
    this.mikCredit = 0,
    this.status = 'online',
    this.statusMessage = '',
    this.gender = '',
    this.dob = '',
    this.age,
    this.country = '',
    this.locationName = '',
    this.activeFrame = '',
    this.giftsReceived = 0,
    this.giftsWorth = 0,
    this.footprints = 0,
    this.loginStreak = 0,
    this.isBot = false,
    this.online = false,
    this.hasTransferPin = false,
    this.emailVerified = false,
    this.progress = const {},
    this.unlocks = const {},
    this.distanceKm,
  });

  factory MigUser.fromJson(Map<String, dynamic> j) {
    Map<String, dynamic> av = {};
    if (j['avatar'] is Map) {
      av = Map<String, dynamic>.from(j['avatar'] as Map);
    }
    return MigUser(
      id: _toInt(j['id']),
      username: (j['username'] ?? '').toString().toLowerCase(),
      displayName: (j['displayName'] ?? j['display_name'] ?? j['username'] ?? '').toString(),
      email: (j['email'] ?? '').toString(),
      bio: (j['bio'] ?? '').toString(),
      avatar: av,
      role: (j['role'] ?? 'user').toString(),
      roomRole: (j['roomRole'] ?? j['room_role'] ?? 'member').toString(),
      level: _toInt(j['level'], 1),
      xp: _toInt(j['xp']),
      mikCredit: _toInt(j['mikCredit'] ?? j['mik_credit']),
      status: (j['status'] ?? 'online').toString(),
      statusMessage: (j['statusMessage'] ?? j['status_message'] ?? '').toString(),
      gender: (j['gender'] ?? '').toString(),
      dob: (j['dob'] ?? '').toString(),
      age: j['age'] is num ? (j['age'] as num).toInt() : null,
      country: (j['country'] ?? '').toString(),
      locationName: (j['locationName'] ?? j['location_name'] ?? '').toString(),
      activeFrame: (j['activeFrame'] ?? j['active_frame'] ?? '').toString(),
      giftsReceived: _toInt(j['giftsReceived'] ?? j['gifts_received']),
      giftsWorth: _toInt(j['giftsWorth'] ?? j['gifts_worth']),
      footprints: _toInt(j['footprints']),
      loginStreak: _toInt(j['loginStreak'] ?? j['login_streak']),
      isBot: j['isBot'] == true || j['is_bot'] == 1,
      online: j['online'] == true,
      hasTransferPin: j['hasTransferPin'] == true,
      emailVerified: j['emailVerified'] == true,
      progress: j['progress'] is Map ? Map<String, dynamic>.from(j['progress'] as Map) : const {},
      unlocks: j['unlocks'] is Map ? Map<String, dynamic>.from(j['unlocks'] as Map) : const {},
      distanceKm: j['distanceKm'] is num ? (j['distanceKm'] as num).toDouble() : null,
    );
  }

  int get intoLevel => _toInt(progress['intoLevel']);
  int get neededForNext => _toInt(progress['neededForNext'], 100);
  int get levelPercent => _toInt(progress['percent']);

  MigUser copyWith({
    String? displayName,
    String? bio,
    Map<String, dynamic>? avatar,
    int? level,
    int? xp,
    int? mikCredit,
    String? status,
    String? statusMessage,
    String? activeFrame,
    bool? online,
    Map<String, dynamic>? progress,
  }) {
    return MigUser(
      id: id,
      username: username,
      displayName: displayName ?? this.displayName,
      email: email,
      bio: bio ?? this.bio,
      avatar: avatar ?? this.avatar,
      role: role,
      roomRole: roomRole,
      level: level ?? this.level,
      xp: xp ?? this.xp,
      mikCredit: mikCredit ?? this.mikCredit,
      status: status ?? this.status,
      statusMessage: statusMessage ?? this.statusMessage,
      gender: gender,
      dob: dob,
      age: age,
      country: country,
      locationName: locationName,
      activeFrame: activeFrame ?? this.activeFrame,
      giftsReceived: giftsReceived,
      giftsWorth: giftsWorth,
      footprints: footprints,
      loginStreak: loginStreak,
      isBot: isBot,
      online: online ?? this.online,
      hasTransferPin: hasTransferPin,
      emailVerified: emailVerified,
      progress: progress ?? this.progress,
      unlocks: unlocks,
      distanceKm: distanceKm,
    );
  }

  bool get canCreateRoom => unlocks['canCreateRoom'] == true || level >= 3;
  bool get canCreatePrivateRoom => unlocks['canCreatePrivateRoom'] == true || level >= 20;
  bool get isStaff => ['moderator', 'staff', 'admin', 'platform_admin', 'super_admin'].contains(role);
}

class MigRoom {
  final int id;
  final String name;
  final String slug;
  final String description;
  final String icon;
  final String category;
  final int? ownerId;
  final bool isPrivate;
  final bool isSystem;
  final bool isLocked;
  final int minLevel;
  final String silencedUntil;
  final String announcement;
  final int capacity;
  final int live;
  final bool isDm;
  final int? peerId;
  final String? peerRole;

  const MigRoom({
    required this.id,
    required this.name,
    required this.slug,
    this.description = '',
    this.icon = '💬',
    this.category = 'general',
    this.ownerId,
    this.isPrivate = false,
    this.isSystem = false,
    this.isLocked = false,
    this.minLevel = 0,
    this.silencedUntil = '',
    this.announcement = '',
    this.capacity = 25,
    this.live = 0,
    this.isDm = false,
    this.peerId,
    this.peerRole,
  });

  factory MigRoom.fromJson(Map<String, dynamic> j) {
    final slug = (j['slug'] ?? '').toString();
    return MigRoom(
      id: _toInt(j['id']),
      name: (j['name'] ?? 'Room').toString(),
      slug: slug,
      description: (j['description'] ?? '').toString(),
      icon: (j['icon'] ?? '💬').toString(),
      category: (j['category'] ?? 'general').toString(),
      ownerId: j['owner_id'] is num ? (j['owner_id'] as num).toInt() : null,
      isPrivate: j['is_private'] == 1 || j['isPrivate'] == true,
      isSystem: j['is_system'] == 1 || j['isSystem'] == true,
      isLocked: j['is_locked'] == 1 || j['isLocked'] == true,
      minLevel: _toInt(j['min_level']),
      silencedUntil: (j['silenced_until'] ?? '').toString(),
      announcement: (j['announcement'] ?? '').toString(),
      capacity: _toInt(j['capacity'], 25),
      live: _toInt(j['live']),
      isDm: j['isDm'] == true || slug.startsWith('dm-'),
      peerId: j['peerId'] is num ? (j['peerId'] as num).toInt() : null,
      peerRole: j['peerRole']?.toString(),
    );
  }

  MigRoom copyWith({
    String? name,
    String? icon,
    int? live,
    int? capacity,
    bool? isDm,
    int? peerId,
    String? peerRole,
  }) => MigRoom(
        id: id,
        name: name ?? this.name,
        slug: slug,
        description: description,
        icon: icon ?? this.icon,
        category: category,
        ownerId: ownerId,
        isPrivate: isPrivate,
        isSystem: isSystem,
        isLocked: isLocked,
        minLevel: minLevel,
        silencedUntil: silencedUntil,
        announcement: announcement,
        capacity: capacity ?? this.capacity,
        live: live ?? this.live,
        isDm: isDm ?? this.isDm,
        peerId: peerId ?? this.peerId,
        peerRole: peerRole ?? this.peerRole,
      );
}

class MigMessage {
  final int id;
  final int roomId;
  final int? userId;
  final String content;
  final String imageUrl;
  final bool isAction;
  final bool isSystem;
  final bool isDeleted;
  final String createdAt;
  final MigUser? author;
  final String roomRole;
  final String gameTag;
  final String botDisplayName;
  final int? replyToId;
  final String replyToUser;
  final String replyToText;
  final List<Map<String, dynamic>> reactions;

  const MigMessage({
    required this.id,
    required this.roomId,
    this.userId,
    required this.content,
    this.imageUrl = '',
    this.isAction = false,
    this.isSystem = false,
    this.isDeleted = false,
    this.createdAt = '',
    this.author,
    this.roomRole = 'member',
    this.gameTag = '',
    this.botDisplayName = '',
    this.replyToId,
    this.replyToUser = '',
    this.replyToText = '',
    this.reactions = const [],
  });

  MigMessage copyWith({
    String? content,
    bool? isDeleted,
    List<Map<String, dynamic>>? reactions,
  }) =>
      MigMessage(
        id: id,
        roomId: roomId,
        userId: userId,
        content: content ?? this.content,
        imageUrl: imageUrl,
        isAction: isAction,
        isSystem: isSystem,
        isDeleted: isDeleted ?? this.isDeleted,
        createdAt: createdAt,
        author: author,
        roomRole: roomRole,
        gameTag: gameTag,
        botDisplayName: botDisplayName,
        replyToId: replyToId,
        replyToUser: replyToUser,
        replyToText: replyToText,
        reactions: reactions ?? this.reactions,
      );

  factory MigMessage.fromJson(Map<String, dynamic> j) {
    final uid = j['userId'] is num
        ? (j['userId'] as num).toInt()
        : (j['user_id'] is num ? (j['user_id'] as num).toInt() : null);

    MigUser? author;
    if (j['author'] is Map) {
      author = MigUser.fromJson(Map<String, dynamic>.from(j['author'] as Map));
    } else if (j['username'] != null || j['displayName'] != null || j['isBot'] == true || j['is_bot'] == 1) {
      // Backend hydrateMessage emits flat author fields (username, displayName, authorRole, isBot, avatar, level).
      final uname = (j['username'] ?? j['displayName'] ?? 'user').toString();
      author = MigUser(
        id: uid ?? 0,
        username: uname,
        displayName: (j['displayName'] ?? j['display_name'] ?? uname).toString(),
        avatar: j['avatar'] is Map ? Map<String, dynamic>.from(j['avatar'] as Map) : const {},
        role: (j['authorRole'] ?? j['author_role'] ?? j['role'] ?? 'user').toString(),
        roomRole: (j['roomRole'] ?? j['room_role'] ?? 'member').toString(),
        level: _toInt(j['level'], 1),
        isBot: j['isBot'] == true || j['is_bot'] == 1,
      );
    }
    final reacts = <Map<String, dynamic>>[];
    if (j['reactions'] is List) {
      for (final r in j['reactions'] as List) {
        if (r is Map) reacts.add(Map<String, dynamic>.from(r));
      }
    }
    final replyObj = j['replyTo'] is Map ? Map<String, dynamic>.from(j['replyTo'] as Map) : null;
    return MigMessage(
      id: _toInt(j['id']),
      roomId: _toInt(j['roomId'] ?? j['room_id']),
      userId: uid ?? author?.id,
      content: (j['content'] ?? '').toString(),
      imageUrl: (j['imageUrl'] ?? j['image_url'] ?? '').toString(),
      isAction: j['isAction'] == true || j['is_action'] == 1,
      isSystem: j['isSystem'] == true,
      isDeleted: j['isDeleted'] == true || j['is_deleted'] == 1,
      createdAt: (j['createdAt'] ?? j['created_at'] ?? '').toString(),
      author: author,
      roomRole: (j['roomRole'] ?? j['room_role'] ?? author?.roomRole ?? 'member').toString(),
      gameTag: (j['gameTag'] ?? '').toString(),
      botDisplayName: (j['displayName'] ?? j['display_name'] ?? '').toString(),
      replyToId: replyObj?['id'] is num ? (replyObj!['id'] as num).toInt() : null,
      replyToUser: (replyObj?['username'] ?? j['reply_to_user'] ?? '').toString(),
      replyToText: (replyObj?['text'] ?? j['reply_to_text'] ?? '').toString(),
      reactions: reacts,
    );
  }
}

class MigAlert {
  final int id;
  final String type;
  final Map<String, dynamic> body;
  final bool isRead;
  final String createdAt;

  const MigAlert({
    required this.id,
    required this.type,
    required this.body,
    required this.isRead,
    required this.createdAt,
  });

  factory MigAlert.fromJson(Map<String, dynamic> j) {
    return MigAlert(
      id: _toInt(j['id']),
      type: (j['type'] ?? 'system').toString(),
      body: j['body'] is Map ? Map<String, dynamic>.from(j['body'] as Map) : const {},
      isRead: j['isRead'] == true || j['is_read'] == 1,
      createdAt: (j['createdAt'] ?? j['created_at'] ?? '').toString(),
    );
  }
}

class MigBuzzItem {
  final int id;
  final String kind;
  final int? actorId;
  final String actorName;
  final String actorRole;
  final Map<String, dynamic> actorAvatar;
  final String actorFrame;
  final String icon;
  final String headline;
  final String detail;
  final int amount;
  final String roomName;
  final int likes; // total reactions
  final bool likedByMe;
  final String createdAt;
  final String imageUrl;
  final String videoUrl;
  final List<String> images;
  final String audience; // public | followers | friends | private
  final int comments;
  final String text;
  final bool official;
  final Map<String, int> reactions;
  final String myReaction;
  final int reposts;
  final bool repostedByMe;
  final int tips;
  final bool pinned;
  final String editedAt;
  final int? repostOf;
  final MigBuzzItem? original;
  final bool originalMissing;
  final String title;
  final String place;
  final List<String> tags;
  final int saves;
  final bool savedByMe;
  final int coverIndex;
  final int? placeId;
  final String placeIcon;
  final String cardStyle;
  final Map<String, dynamic>? event; // the event this post tags
  final Map<String, dynamic>? gift; // a gift shown off on this post

  const MigBuzzItem({
    required this.id,
    required this.kind,
    this.actorId,
    required this.actorName,
    this.actorRole = 'user',
    this.actorAvatar = const {},
    this.actorFrame = '',
    this.icon = '⚡',
    required this.headline,
    this.detail = '',
    this.amount = 0,
    this.roomName = '',
    this.likes = 0,
    this.likedByMe = false,
    this.createdAt = '',
    this.imageUrl = '',
    this.videoUrl = '',
    this.images = const [],
    this.audience = 'public',
    this.comments = 0,
    this.text = '',
    this.official = false,
    this.reactions = const {},
    this.myReaction = '',
    this.reposts = 0,
    this.repostedByMe = false,
    this.tips = 0,
    this.pinned = false,
    this.editedAt = '',
    this.repostOf,
    this.original,
    this.originalMissing = false,
    this.title = '',
    this.place = '',
    this.tags = const [],
    this.saves = 0,
    this.savedByMe = false,
    this.coverIndex = 0,
    this.placeId,
    this.placeIcon = '',
    this.cardStyle = '',
    this.event,
    this.gift,
  });

  bool get isRepost => repostOf != null;

  /// Reactions, comments, reposts and tips live on the original post when this one is a repost.
  MigBuzzItem get target => original ?? this;

  List<String> get allImages => images.isNotEmpty ? images : (imageUrl.isNotEmpty ? [imageUrl] : const []);

  factory MigBuzzItem.fromJson(Map<String, dynamic> j) {
    final rx = <String, int>{};
    if (j['reactions'] is Map) {
      (j['reactions'] as Map).forEach((k, v) => rx[k.toString()] = _toInt(v));
    }
    final orig = j['original'];
    final origMap = orig is Map ? Map<String, dynamic>.from(orig) : null;
    final missing = origMap != null && origMap['missing'] == true;
    return MigBuzzItem(
      id: _toInt(j['id']),
      kind: (j['kind'] ?? 'post').toString(),
      actorId: j['actorId'] is num ? (j['actorId'] as num).toInt() : null,
      actorName: (j['actorName'] ?? '').toString(),
      actorRole: (j['actorRole'] ?? 'user').toString(),
      actorAvatar: j['actorAvatar'] is Map ? Map<String, dynamic>.from(j['actorAvatar'] as Map) : const {},
      actorFrame: (j['actorFrame'] ?? '').toString(),
      icon: (j['icon'] ?? '⚡').toString(),
      headline: (j['headline'] ?? '').toString(),
      detail: (j['detail'] ?? '').toString(),
      amount: _toInt(j['amount']),
      roomName: (j['roomName'] ?? '').toString(),
      likes: _toInt(j['likes']),
      likedByMe: j['likedByMe'] == true,
      createdAt: (j['createdAt'] ?? '').toString(),
      imageUrl: (j['imageUrl'] ?? '').toString(),
      videoUrl: (j['videoUrl'] ?? '').toString(),
      images: j['images'] is List ? (j['images'] as List).map((e) => e.toString()).toList() : const [],
      audience: (j['audience'] ?? 'public').toString(),
      comments: _toInt(j['comments']),
      text: (j['text'] ?? j['detail'] ?? '').toString(),
      official: j['official'] == true,
      reactions: rx,
      myReaction: (j['myReaction'] ?? '').toString(),
      reposts: _toInt(j['reposts']),
      repostedByMe: j['repostedByMe'] == true,
      tips: _toInt(j['tips']),
      pinned: j['pinned'] == true,
      editedAt: (j['editedAt'] ?? '').toString(),
      repostOf: j['repostOf'] is num ? (j['repostOf'] as num).toInt() : null,
      original: origMap != null && !missing ? MigBuzzItem.fromJson(origMap) : null,
      originalMissing: missing,
      title: (j['title'] ?? '').toString(),
      place: (j['place'] ?? '').toString(),
      tags: j['tags'] is List ? (j['tags'] as List).map((e) => e.toString()).toList() : const [],
      saves: _toInt(j['saves']),
      savedByMe: j['savedByMe'] == true,
      coverIndex: _toInt(j['coverIndex']),
      placeId: j['placeId'] is num ? (j['placeId'] as num).toInt() : null,
      cardStyle: (j['cardStyle'] ?? '').toString(),
      event: j['event'] is Map ? Map<String, dynamic>.from(j['event'] as Map) : null,
      gift: j['gift'] is Map ? Map<String, dynamic>.from(j['gift'] as Map) : null,
      placeIcon: j['placeInfo'] is Map && (j['placeInfo'] as Map)['category'] is Map ? (((j['placeInfo'] as Map)['category'] as Map)['icon'] ?? '').toString() : '',
    );
  }

  MigBuzzItem copyWith({
    int? likes,
    bool? likedByMe,
    int? comments,
    Map<String, int>? reactions,
    String? myReaction,
    int? reposts,
    bool? repostedByMe,
    int? tips,
    MigBuzzItem? original,
    int? saves,
    bool? savedByMe,
  }) =>
      MigBuzzItem(
        id: id,
        kind: kind,
        actorId: actorId,
        actorName: actorName,
        actorRole: actorRole,
        actorAvatar: actorAvatar,
        actorFrame: actorFrame,
        icon: icon,
        headline: headline,
        detail: detail,
        amount: amount,
        roomName: roomName,
        likes: likes ?? this.likes,
        likedByMe: likedByMe ?? this.likedByMe,
        createdAt: createdAt,
        imageUrl: imageUrl,
        videoUrl: videoUrl,
        images: images,
        audience: audience,
        comments: comments ?? this.comments,
        text: text,
        official: official,
        reactions: reactions ?? this.reactions,
        myReaction: myReaction ?? this.myReaction,
        reposts: reposts ?? this.reposts,
        repostedByMe: repostedByMe ?? this.repostedByMe,
        tips: tips ?? this.tips,
        pinned: pinned,
        editedAt: editedAt,
        repostOf: repostOf,
        original: original ?? this.original,
        originalMissing: originalMissing,
        title: title,
        place: place,
        tags: tags,
        saves: saves ?? this.saves,
        savedByMe: savedByMe ?? this.savedByMe,
        coverIndex: coverIndex,
        placeId: placeId,
        placeIcon: placeIcon,
        cardStyle: cardStyle,
        event: event,
        gift: gift,
      );
}

int _toInt(dynamic v, [int fallback = 0]) {
  if (v is int) return v;
  if (v is num) return v.toInt();
  if (v is String) return int.tryParse(v) ?? fallback;
  return fallback;
}
