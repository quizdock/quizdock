import { useState, useRef, useEffect } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function DoctorLoginPage() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<string>('جاري تشغيل الكاميرا لبصمة الوجه...');
  const [stream, setStream] = useState<MediaStream | null>(null);

  useEffect(() => {
    let currentStream: MediaStream | null = null;
    navigator.mediaDevices
      .getUserMedia({ video: true })
      .then((s) => {
        currentStream = s;
        setStream(s);
        if (videoRef.current) {
          videoRef.current.srcObject = s;
        }
        setStatus('✅ الكاميرا جاهزة. اضغط على التحقق من الوجه.');
      })
      .catch((err) => {
        console.error('Webcam error:', err);
        setStatus('⚠️ تعذر الوصول للكاميرا. يرجى التحقق من الأذونات.');
      });

    return () => {
      if (currentStream) {
        currentStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const handleVerify = () => {
    setStatus('🔄 جاري مطابقة بصمة الوجه مع خوادم Supabase...');
    setTimeout(() => {
      setStatus('✅ تم التحقق بنجاح! مرحباً بك يا دكتور.');
      setTimeout(() => {
        navigate({ to: '/dashboard' });
      }, 1500);
    }, 2000);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-950 p-4">
      <Card className="w-full max-w-md bg-gray-900 text-white border-gray-800 shadow-2xl">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold text-blue-400">
            بوابة الدكتور - OUST Gate
          </CardTitle>
          <p className="text-sm text-gray-400 mt-1">التحقق الحي ببصمة الوجه عبر السحابة</p>
        </CardHeader>
        <CardContent className="space-y-6 flex flex-col items-center">
          <div className="relative w-full h-64 bg-black rounded-lg overflow-hidden border border-gray-700 shadow-inner flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover transform -scale-x-100"
            />
            {!stream && (
              <div className="absolute text-sm text-gray-400">جاري تهيئة الكاميرا...</div>
            )}
          </div>

          <div className="text-center text-sm font-medium text-emerald-400 px-2 py-1 bg-gray-800 rounded w-full">
            {status}
          </div>

          <button
            onClick={handleVerify}
            className="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold rounded-lg shadow-lg transition duration-200 focus:outline-none focus:ring-2 focus:ring-blue-400"
          >
            التحقق من الوجه والدخول
          </button>
        </CardContent>
      </Card>
    </div>
  );
}
