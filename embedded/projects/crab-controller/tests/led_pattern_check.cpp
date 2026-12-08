#include "led_pattern.h"
#include <cassert>

int main() {
  using namespace crab;
  assert(grb({0x12, 0x34, 0x56}) == 0x341256);
  for (unsigned frame = 0; frame < chaseFrames; ++frame) {
    auto pixels = pixelsFor(Lamp::chase, frame);
    for (unsigned i = 0; i < pixelCount; ++i) {
      const uint32_t expected = i != frame % pixelCount ? 0 :
          frame < pixelCount ? 0x002000 : frame < 2 * pixelCount ? 0x200000 : 0x000020;
      assert(grb(pixels[i]) == expected);
    }
  }
  for (auto pixel : pixelsFor(Lamp::chase, chaseFrames)) assert(grb(pixel) == 0);
  assert(grb(pixelsFor(Lamp::ready, 0)[0]) == 0x180000);
  assert(grb(pixelsFor(Lamp::fault, 0)[0]) == 0x001800);
  assert(whiteLevel(10) == 26 && whiteLevel(25) == 64 &&
         whiteLevel(50) == 128 && whiteLevel(100) == 255);
  for (auto pixel : pixelsFor(Lamp::whiteLoad, 100)) assert(grb(pixel) == 0xffffff);
  for (auto pixel : pixelsFor(Lamp::whiteLoad, 99)) assert(grb(pixel) == 0);
}
