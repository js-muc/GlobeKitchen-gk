import Link from "next/link";
import Image from "next/image";

export default function Home() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-green-50 via-white to-green-100 px-4">

      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-xl p-8 md:p-12 text-center">

        {/* Logo */}
        <div className="flex justify-center mb-6">
          <div className="relative w-32 h-32 md:w-40 md:h-40">
            <Image
              src="/logo.png"
              alt="Globe Organic Kitchen Logo"
              fill
              priority
              className="object-contain drop-shadow-lg"
            />
          </div>
        </div>

        {/* Title */}
        <h1 className="text-3xl md:text-5xl font-extrabold text-gray-800 tracking-tight">
          Globe Organic Kitchen
        </h1>

        {/* Subtitle */}
        <p className="mt-3 text-gray-500 text-base md:text-lg">
          Smart Restaurant Management System
        </p>

        {/* Button */}
        <div className="mt-8">
          <Link
            href="/dashboard"
            className="inline-block px-8 py-3 bg-green-600 text-white rounded-xl shadow-md hover:bg-green-700 hover:scale-105 transition-all duration-200 text-lg font-semibold"
          >
            Go to Dashboard
          </Link>
        </div>

        {/* Footer */}
        <p className="mt-10 text-xs text-gray-400">
          © {new Date().getFullYear()} Globe Organic Kitchen. All rights reserved.
        </p>

      </div>
    </main>
  );
}