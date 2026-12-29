import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/protocol.dart';
import '../../core/theme.dart';
import '../../state/auth_state.dart';
import '../../widgets/common.dart';

/// Shown while the stored session is verified with `GET /auth/me`. If the server cannot be
/// reached it turns into the full-screen offline state with Retry.
class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthState>();
    final error = auth.restoreError;
    final t = Theme.of(context).textTheme;
    if (error != null) {
      return Scaffold(
        body: SafeArea(
          child: OfflineView(
            message: error,
            onRetry: auth.restore,
            secondary: TextButton(onPressed: auth.logout, child: const Text('Sign out')),
          ),
        ),
      );
    }
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          const Spacer(flex: 3),
          const GhMark(size: 88),
          const SizedBox(height: 24),
          Text(Brand.wordmark, textScaler: TextScaler.noScaling, style: ghHeading(context, size: 34).copyWith(letterSpacing: 3)),
          const SizedBox(height: 8),
          Text(Brand.tagline, style: t.bodyLarge?.copyWith(color: GhColors.of(context).muted)),
          const Spacer(flex: 3),
          const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2.5)),
          const Spacer(),
        ]),
      ),
    );
  }
}
