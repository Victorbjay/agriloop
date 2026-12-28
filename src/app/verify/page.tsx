"use client";

import Navbar from '@/components/layout/Navbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { ShieldCheck, Loader2, CheckCircle2, ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useUser } from '@/firebase';
import { useRouter } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { verifyNinAction } from '@/app/actions/profile';

type VerificationStep = 'START' | 'NIN_VALIDATION' | 'SUCCESS';

export default function VerificationPage() {
  const { user, isUserLoading } = useUser();
  const { toast } = useToast();
  const router = useRouter();

  const [step, setStep] = useState<VerificationStep>('START');
  const [loading, setLoading] = useState(false);
  const [nin, setNin] = useState('');

  // Verification runs entirely on the server: it checks the NIN and writes the badge.
  const handleNinValidation = async () => {
    const trimmedNin = nin.trim();
    if (!/^\d{11}$/.test(trimmedNin)) {
      toast({ title: "Invalid NIN", description: "NIN must be 11 digits.", variant: "destructive" });
      return;
    }
    if (!user) return;
    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const result = await verifyNinAction({ idToken, nin: trimmedNin });
      if (result.verified) {
        setStep('SUCCESS');
      } else {
        toast({ title: "Verification failed", description: result.message, variant: "destructive" });
      }
    } catch (error) {
      toast({ title: "Error", description: error instanceof Error ? error.message : 'Something went wrong.', variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (isUserLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    router.push('/login');
    return null;
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center p-4 py-12">
        <Card className="w-full max-w-xl border-none shadow-xl">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto bg-primary w-12 h-12 rounded-xl flex items-center justify-center mb-2">
              <ShieldCheck className="text-primary-foreground h-8 w-8" />
            </div>
            <CardTitle className="text-2xl font-black">
              {step === 'START' && 'Verify Your Identity'}
              {step === 'NIN_VALIDATION' && 'Enter NIN'}
              {step === 'SUCCESS' && 'Verified!'}
            </CardTitle>
            <CardDescription>
              {step === 'START' && 'Complete your verification to earn a trust badge and list items.'}
              {step === 'NIN_VALIDATION' && 'We use Interswitch to validate your identity against your profile name.'}
              {step === 'SUCCESS' && 'Your profile has been upgraded with a Bronze Badge.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">

            {step === 'START' && (
              <div className="space-y-4">
                <div className="rounded-xl bg-muted/30 p-6 text-center space-y-4">
                  <p className="text-sm text-muted-foreground">Verified users can trade at unlimited volumes and appear higher in marketplace search results.</p>
                </div>
                <Button className="w-full font-bold h-11" onClick={() => setStep('NIN_VALIDATION')}>
                  Start NIN Check <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            )}

            {step === 'NIN_VALIDATION' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>National Identification Number (NIN)</Label>
                  <Input
                    inputMode="numeric"
                    placeholder="Enter 11-digit NIN"
                    value={nin}
                    onChange={(e) => setNin(e.target.value)}
                    maxLength={11}
                  />
                </div>
                <Button className="w-full font-bold h-11" onClick={handleNinValidation} disabled={loading}>
                  {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Verify with Interswitch
                </Button>
                <Button variant="ghost" className="w-full" onClick={() => setStep('START')}>Back</Button>
              </div>
            )}

            {step === 'SUCCESS' && (
              <div className="text-center space-y-6 py-4">
                <div className="mx-auto bg-green-100 w-20 h-20 rounded-full flex items-center justify-center">
                  <CheckCircle2 className="text-green-600 h-12 w-12" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-2xl font-black">Success!</h3>
                  <p className="text-muted-foreground">You are now a verified AgriLoop partner.</p>
                </div>
                <Button className="w-full font-bold h-11" onClick={() => router.push('/dashboard')}>
                  Back to Dashboard
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
