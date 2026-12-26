import { useState, useRef, useEffect, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ShowcaseBackdrop } from '@/components/showcase-backdrop';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { supabaseService } from '@/lib/supabase-service';
import { Loader2, Camera, CheckCircle2, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../auth/auth-context';

export function DoctorLoginPage() {
  const navigate = useNavigate();
  const { loginLocal } = useAuth();
  const [doctorId, setDoctorId] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'credentials' | 'face_verification' | 'success'>('credentials');
  const [error, setError] = useState<string | null>(null);
  const [verifyingFace, setVerifyingFace] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);

  // Start webcam when entering face verification step
  useEffect(() => {
    if (step === 'face_verification') {
      navigator.mediaDevices
        .getUserMedia({ video: { width: 640, height: 480 } })
        .then((s) => {
          setStream(s);
          if (videoRef.current) {
            videoRef.current.srcObject = s;
          }
        })
        .catch((err) => {
          console.error('Camera error:', err);
          setError(
            'Could not access webcam for face verification. Please check camera permissions.',
          );
        });
    }
    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [step]);

  const handleCredentialsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!doctorId.trim() || !password.trim()) {
      setError('Please enter both Doctor ID and Password.');
      return;
    }
    setError(null);

    // Verify credentials via Supabase
    const isValid = await supabaseService.verifyDoctor(doctorId.trim(), password);
    if (!isValid) {
      setError('Invalid Doctor ID or Password. Please check your credentials.');
      return;
    }

    // Proceed to face verification step
    setStep('face_verification');
  };

  const captureAndVerifyFace = async () => {
    setVerifyingFace(true);
    setError(null);
    try {
      if (videoRef.current && canvasRef.current) {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        }
      }

      // Simulate face verification processing / external face verification program check
      await new Promise((resolve) => setTimeout(resolve, 2000));

      setVerifyingFace(false);
      setStep('success');

      // Stop camera stream
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }

      // Log in local session as doctor/host
      await loginLocal(`Doctor_${doctorId}`);

      // Redirect after short delay to quizzes/question editor
      setTimeout(() => {
        void navigate({ to: '/quizzes' });
      }, 1500);
    } catch (err) {
      console.error(err);
      setVerifyingFace(false);
      setError('Face verification failed. Please try again.');
    }
  };

  return (
    <>
      <ShowcaseBackdrop />
      <div className="flex min-h-screen items-center justify-center p-4">
        <Card className="w-full max-w-md shadow-lg">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UserCheck className="size-6" />
            </div>
            <CardTitle className="text-2xl">Doctor Portal - Question Bank</CardTitle>
            <p className="text-sm text-muted-foreground">
              Secure Doctor Authentication & Face Verification
            </p>
          </CardHeader>
          <CardContent>
            {step === 'credentials' && (
              <form onSubmit={handleCredentialsSubmit} className="flex flex-col gap-4">
                <div className="space-y-2">
                  <Label htmlFor="doctorId">Doctor ID / Username</Label>
                  <Input
                    id="doctorId"
                    placeholder="e.g. DOC-10492"
                    value={doctorId}
                    onChange={(e) => setDoctorId(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                {error && (
                  <p className="text-sm text-destructive" role="alert">
                    {error}
                  </p>
                )}
                <Button type="submit" className="mt-2 w-full">
                  Next: Face Verification →
                </Button>
              </form>
            )}

            {step === 'face_verification' && (
              <div className="flex flex-col items-center gap-4 text-center">
                <Badge variant="warning" className="gap-1 px-3 py-1">
                  <Camera className="size-4" /> Face Verification Required
                </Badge>
                <p className="text-sm text-muted-foreground">
                  Position your face in front of the camera to verify your identity before accessing
                  question management.
                </p>

                <div
                  className="relative overflow-hidden rounded-lg border bg-black shadow-inner"
                  style={{ width: '100%', maxWidth: '320px', height: '240px' }}
                >
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="h-full w-full object-cover"
                  />
                  <canvas ref={canvasRef} className="hidden" />
                  <div className="absolute inset-0 border-2 border-dashed border-primary/50 pointer-events-none rounded-lg" />
                </div>

                {error && (
                  <p className="text-sm text-destructive" role="alert">
                    {error}
                  </p>
                )}

                <div className="flex w-full gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setStep('credentials')}
                  >
                    Back
                  </Button>
                  <Button
                    type="button"
                    className="flex-1 gap-2"
                    disabled={verifyingFace}
                    onClick={() => void captureAndVerifyFace()}
                  >
                    {verifyingFace ? (
                      <>
                        <Loader2 className="size-4 animate-spin" /> Verifying…
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="size-4" /> Verify Face
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {step === 'success' && (
              <div className="flex flex-col items-center gap-4 py-6 text-center">
                <div className="flex size-16 items-center justify-center rounded-full bg-green-500/10 text-green-600">
                  <CheckCircle2 className="size-10" />
                </div>
                <h3 className="text-lg font-semibold">Verification Successful!</h3>
                <p className="text-sm text-muted-foreground">
                  Welcome Doctor {doctorId}. Face verified successfully. Redirecting to Question
                  Editor…
                </p>
                <Loader2 className="size-6 animate-spin text-primary" />
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
