#pragma once
#include <array>
#include <cstdint>

namespace crab {
constexpr std::size_t pixelCount = 30;
struct Rgb { uint8_t r, g, b; };
using Pixels = std::array<Rgb, pixelCount>;

enum class Lamp { off, ready, outputActive, fault, chase, whiteLoad };
constexpr unsigned chaseFrames = 3 * pixelCount;
constexpr uint32_t whiteLoadMs = 4000;

inline uint8_t whiteLevel(unsigned percent) {
  return percent == 10 || percent == 25 || percent == 50 || percent == 100 ?
      (percent * 255 + 50) / 100 : 0;
}

inline Pixels pixelsFor(Lamp mode, unsigned frame) {
  Pixels pixels{};
  switch (mode) {
    case Lamp::off: break;
    case Lamp::ready: pixels[0] = {0, 24, 0}; break;
    case Lamp::outputActive: pixels[0] = {24, 9, 0}; break;
    case Lamp::fault: pixels[0] = {24, 0, 0}; break;
    case Lamp::whiteLoad: {
      const auto level = whiteLevel(frame);
      pixels.fill({level, level, level});
      break;
    }
    case Lamp::chase:
      if (frame < chaseFrames) {
        const unsigned color = frame / pixelCount;
        pixels[frame % pixelCount] = {
          uint8_t(color == 0 ? 32 : 0), uint8_t(color == 1 ? 32 : 0), uint8_t(color == 2 ? 32 : 0)
        };
      }
      break;
  }
  return pixels;
}

inline uint32_t grb(Rgb rgb) {
  return (uint32_t(rgb.g) << 16) | (uint32_t(rgb.r) << 8) | rgb.b;
}
}
