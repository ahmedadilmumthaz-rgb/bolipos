"use client";

import { Button, Card, CardBody } from "@/components/ui";

export default function OfflinePage() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <Card className="rounded-3xl max-w-md w-full">
        <CardBody className="p-8 text-center">
        <div className="w-16 h-16 bg-amber-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-2">You&apos;re Offline</h1>
        <p className="text-slate-500 dark:text-slate-400 mb-6">Some features may be unavailable. Sales can still be processed and will sync when you&apos;re back online.</p>
        <Button onClick={() => window.location.reload()} size="lg" className="px-6">Try Again</Button>
        </CardBody>
      </Card>
    </div>
  );
}
