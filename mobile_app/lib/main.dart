import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'core/app_state.dart';
import 'core/theme.dart';
import 'screens/auth_screen.dart';
import 'screens/main_shell.dart';
import 'screens/onboarding_screen.dart';
import 'widgets/dm_banner.dart';
import 'widgets/mig_widgets.dart';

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
    _app.bootstrap();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _app.onLifecycleChanged(state);
  }

  @override
  void dispose() {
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
          title: 'mig33',
          navigatorKey: _navKey,
          scaffoldMessengerKey: _app.messengerKey,
          builder: (ctx, child) => MediaQuery(
            data: MediaQuery.of(ctx).copyWith(textScaler: TextScaler.linear(_app.textScale)),
            child: DmBannerHost(app: _app, navigatorKey: _navKey, child: child ?? const SizedBox.shrink()),
          ),
          debugShowCheckedModeBanner: false,
          theme: buildMigLightTheme(),
          darkTheme: buildMigDarkTheme(),
          themeMode: _app.themeMode,
          home: !_app.initialized
              ? const _SplashScreen()
              : !_app.onboardingSeen
                  ? OnboardingScreen(onComplete: _app.completeOnboarding)
                  : _app.me == null
                      ? AuthScreen(app: _app)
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
