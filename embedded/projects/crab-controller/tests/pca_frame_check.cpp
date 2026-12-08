#include "pca_frame.h"
#include <cassert>

int main() {
  using namespace crab;
  PulseFrame frame{};
  frame[0] = 1500;
  frame[9] = 1600;
  PcaRegisters bytes{};
  assert(pcaDivider == 121);
  assert(encodeFrame(frame, bytes));
  assert(bytes[0] == 0 && bytes[1] == 0 && bytes[2] == 0x33 && bytes[3] == 1);
  assert(bytes[4 * 9 + 2] == 0x48 && bytes[4 * 9 + 3] == 1);
  for (unsigned i = 0; i < pcaChannels; ++i) {
    if (i != 0 && i != 9) {
      assert(bytes[i * 4] == 0 && bytes[i * 4 + 1] == 0 && bytes[i * 4 + 2] == 0);
      assert(bytes[i * 4 + 3] == 0x10);
    }
  }
  auto previous = bytes;
  frame[5] = 65535;
  assert(!encodeFrame(frame, bytes) && bytes == previous);
  assert(encodeFrame(PulseFrame{}, bytes));
  for (unsigned i = 0; i < pcaChannels; ++i) assert(bytes[i * 4 + 3] == 0x10);
  frame.fill(1500);
  keepOnlyChannel(frame, 8);
  assert(encodeFrame(frame, bytes));
  for (unsigned i = 0; i < pcaChannels; ++i) {
    assert(bytes[i * 4 + 3] == (i == 8 ? 1 : 0x10));
  }
}
