import 'package:flutter/material.dart';
import 'widgets/duel_ui.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';
import 'core/app_state.dart';
import 'core/theme.dart';
import 'core/version.dart';
import 'screens/auth_screen.dart';
import 'screens/main_shell.dart';
import 'screens/onboarding_screen.dart';
import 'screens/verify_email_screen.dart';
import 'widgets/dm_banner.dart';
import 'widgets/mig_widgets.dart';
import 'widgets/safety_sheets.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.light,
  ));
  runApp(const Mig33App());
}

class Mig33App extends StatefulWidget {
  const Mig33App({super.key});

  @override
  State<Mig33App> createState() => _Mig33AppState();
}

class _Mig33AppState extends State<Mig33App> with WidgetsBindingObserver {
  final AppState _app = AppState();
  final _navKey = GlobalKey<NavigatorState>();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _app.closePages = () => _navKey.currentState?.popUntil((r) => r.isFirst);
    _app.addListener(_maybeShowUpdate);
    _app.bootstrap().then((_) {
      _app.checkForUpdate();
      _app.checkAppStatus();
    });
  }

  bool _updateOpen = false;

  /// "Update available" popup: shown once a newer build is on the server, until the user taps Later.
  void _maybeShowUpdate() {
    final info = _app.availableUpdate;
    final ctx = _navKey.currentContext;
    if (info == null || _updateOpen || ctx == null || _app.me == null) return;
    _updateOpen = true;
    final base = _app.api.baseUrl;
    final notes = (info['notes'] ?? '').toString();
    showDialog<void>(
      context: ctx,
      barrierDismissible: false,
      builder: (dctx) => AlertDialog(
        title: const Text('Update available'),
        content: SingleChildScrollView(
          child: Text(
            'A new version of mivoo (${info['version']}) is ready — you have v${AppVersion.version}.'
            '${notes.isNotEmpty ? '\n\nWhat\'s new: $notes' : ''}',
            style: const TextStyle(height: 1.35),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () {
              Navigator.pop(dctx);
              _app.dismissUpdate();
            },
            child: const Text('Later'),
          ),
          FilledButton(
            onPressed: () {
              Navigator.pop(dctx);
              launchUrl(Uri.parse('$base/api/releases/download/latest'), mode: LaunchMode.externalApplication);
              _app.dismissUpdate();
            },
            child: const Text('Update now'),
          ),
        ],
      ),
    ).whenComplete(() => _updateOpen = false);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _app.onLifecycleChanged(state);
  }

  @override
  void dispose() {
    _app.removeListener(_maybeShowUpdate);
    WidgetsBinding.instance.removeObserver(this);
    _app.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _app,
      builder: (_, _) {
        return MaterialApp(
          title: 'mivoo',
          navigatorKey: _navKey,
          scaffoldMessengerKey: _app.messengerKey,
          builder: (ctx, child) => MediaQuery(
            data: MediaQuery.of(ctx).copyWith(textScaler: TextScaler.linear(_app.textScale)),
            child: Stack(children: [
              // With the three-button bar, every screen ends above it so no button hides underneath.
              // Gesture navigation (a thin handle) keeps the full height.
              ColoredBox(
                color: Theme.of(ctx).scaffoldBackgroundColor,
                child: SafeArea(
                  top: false,
                  left: false,
                  right: false,
                  bottom: MediaQuery.viewPaddingOf(ctx).bottom >= 40,
                  child: DuelHost(app: _app, child: DmBannerHost(app: _app, navigatorKey: _navKey, child: child ?? const SizedBox.shrink())),
                ),
              ),
              if (_app.eyeComfort)
                Positioned.fill(child: IgnorePointer(child: ColoredBox(color: Color(Theme.of(ctx).brightness == Brightness.dark ? 0x12FF963C : 0x1AFFAA46)))),
            ]),
          ),
          debugShowCheckedModeBanner: false,
          theme: buildMigLightTheme(),
          darkTheme: buildMigDarkTheme(),
          themeMode: _app.themeMode,
          home: !_app.initialized
              ? const _SplashScreen()
              : _app.maintenanceMessage != null || _app.mustUpdate
              ? AppBlockedScreen(app: _app)
              : !_app.onboardingSeen
                  ? OnboardingScreen(app: _app)
                  : _app.me == null
                      ? AuthScreen(app: _app)
                      : _app.emailGate
                          ? VerifyEmailScreen(app: _app)
                          : MainShell(app: _app),
        );
      },
    );
  }
}

class _SplashScreen extends StatelessWidget {
  const _SplashScreen();

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [MigColors.skyTop, MigColors.brand, MigColors.brandDark],
          ),
        ),
        child: const Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              MigBotWidget(size: 86),
              SizedBox(height: 14),
              MigLogoMark(scale: 1.2),
              SizedBox(height: 22),
              CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5),
            ],
          ),
        ),
      ),
    );
  }
}
