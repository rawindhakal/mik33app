import 'dart:async';
import 'package:flutter/material.dart';
import '../core/app_state.dart';
import '../core/models.dart';
import '../core/theme.dart';
import 'photo_tools.dart';

/// "💬 n" button that opens the comment thread of a Buzz post.
class BuzzCommentButton extends StatelessWidget {
  final AppState app;
  final MigBuzzItem item;
  const BuzzCommentButton({super.key, required this.app, required this.item});

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return InkWell(
      borderRadius: BorderRadius.circular(999),
      onTap: () => showModalBottomSheet(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        backgroundColor: pal.card,
        builder: (_) => _CommentSheet(app: app, buzzId: item.id),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        child: Text('💬 ${item.comments}', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: pal.ink)),
      ),
    );
  }
}

class _CommentSheet extends StatefulWidget {
  final AppState app;
  final int buzzId;
  const _CommentSheet({required this.app, required this.buzzId});

  @override
  State<_CommentSheet> createState() => _CommentSheetState();
}

class _CommentSheetState extends State<_CommentSheet> {
  final _ctrl = TextEditingController();
  List<Map> _list = const [];
  bool _loading = true;
  bool _sending = false;
  StreamSubscription? _sub;

  @override
  void initState() {
    super.initState();
    _load();
    _sub = widget.app.buzzCommented.listen((id) {
      if (id == widget.buzzId) _load();
    });
  }

  @override
  void dispose() {
    _sub?.cancel();
    _ctrl.dispose();
    super.dispose();
  }

  void _apply(Map res) {
    if (!mounted) return;
    setState(() {
      _list = ((res['comments'] as List?) ?? []).whereType<Map>().toList();
      _loading = false;
    });
  }

  Future<void> _load() async {
    try {
      _apply(await widget.app.api.get('/buzz/${widget.buzzId}/comments'));
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _send() async {
    final text = _ctrl.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      _apply(await widget.app.api.post('/buzz/${widget.buzzId}/comments', {'text': text}));
      _ctrl.clear();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _sending = false);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.6,
        child: Column(
          children: [
            Text('Comments', style: TextStyle(color: pal.ink, fontWeight: FontWeight.w900, fontSize: 15)),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _list.isEmpty
                      ? Center(child: Text('No comments yet.', style: TextStyle(color: pal.muted)))
                      : ListView(
                          padding: const EdgeInsets.all(14),
                          children: [
                            for (final c in _list)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 10),
                                child: Text.rich(TextSpan(children: [
                                  TextSpan(
                                    text: '${c['username']}  ',
                                    style: TextStyle(fontWeight: FontWeight.w800, color: MigColors.usernameColor(role: c['role']?.toString())),
                                  ),
                                  TextSpan(text: '${c['content']}', style: TextStyle(color: pal.ink)),
                                ])),
                              ),
                          ],
                        ),
            ),
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 4, 8, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _ctrl,
                        maxLength: 220,
                        textInputAction: TextInputAction.send,
                        onSubmitted: (_) => _send(),
                        decoration: const InputDecoration(counterText: '', hintText: 'Add a comment…', isDense: true),
                      ),
                    ),
                    IconButton(onPressed: _sending ? null : _send, icon: const Icon(Icons.send_rounded, color: MigColors.brand)),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Post box with photo attach and Friends / Everyone audience.
class BuzzComposer extends StatefulWidget {
  final AppState app;
  const BuzzComposer({super.key, required this.app});

  @override
  State<BuzzComposer> createState() => _BuzzComposerState();
}

class _BuzzComposerState extends State<BuzzComposer> {
  final _ctrl = TextEditingController();
  String _photo = '';
  String _audience = 'friends';
  bool _posting = false;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _post() async {
    final text = _ctrl.text.trim();
    if (_photo.isEmpty && text.length < 2) {
      widget.app.showToast('Write something or add a photo', isError: true);
      return;
    }
    setState(() => _posting = true);
    try {
      await widget.app.api.post('/buzz', {'text': text, 'imageUrl': _photo, 'audience': _audience});
      _ctrl.clear();
      _photo = '';
      widget.app.showToast('Posted!');
      await widget.app.refreshBuzz();
    } catch (e) {
      widget.app.showToast(e.toString(), isError: true);
    }
    if (mounted) setState(() => _posting = false);
  }

  @override
  Widget build(BuildContext context) {
    final pal = MigPalette.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _ctrl,
                maxLength: 220,
                decoration: const InputDecoration(
                  counterText: '',
                  hintText: "What's on your mind?",
                  isDense: true,
                  contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                ),
                onSubmitted: (_) => _post(),
              ),
            ),
            const SizedBox(width: 8),
            FilledButton(onPressed: _posting ? null : _post, child: Text(_posting ? '…' : 'Post')),
          ],
        ),
        if (_photo.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(
              children: [
                MigPhoto(app: widget.app, url: _photo, maxHeight: 90),
                TextButton(onPressed: () => setState(() => _photo = ''), child: const Text('Remove')),
              ],
            ),
          ),
        Row(
          children: [
            TextButton.icon(
              onPressed: () async {
                final url = await pickAndUploadPhoto(context, widget.app);
                if (url != null && mounted) setState(() => _photo = url);
              },
              icon: const Icon(Icons.photo_camera_rounded, size: 18),
              label: const Text('Photo'),
            ),
            const Spacer(),
            DropdownButtonHideUnderline(
              child: DropdownButton<String>(
                value: _audience,
                dropdownColor: pal.card,
                style: TextStyle(color: pal.ink, fontWeight: FontWeight.w700, fontSize: 12.5),
                items: const [
                  DropdownMenuItem(value: 'friends', child: Text('👥 Friends')),
                  DropdownMenuItem(value: 'public', child: Text('🌍 Everyone')),
                ],
                onChanged: (v) => setState(() => _audience = v ?? 'friends'),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
