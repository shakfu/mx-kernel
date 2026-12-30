// Tests for message signing, which patch xeus-zmq-0004 moves to CommonCrypto on
// macOS. A wrong signature makes every Jupyter client drop the message.

#include "doctest.h"

#include <stdexcept>
#include <string>

#include "xauthentication.hpp"

namespace {

xeus::xraw_buffer raw(const std::string& s) {
    return xeus::xraw_buffer(reinterpret_cast<const unsigned char*>(s.data()), s.size());
}

} // namespace

TEST_CASE("message signatures are HMAC-SHA256 over the four parts") {
    // RFC 4231, test case 2, with the data split as a message is.
    const std::string a = "what do ya ", b = "want ", c = "for ", d = "nothing?";
    const std::string expected =
        "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843";
    auto auth = xeus::make_xauthentication("hmac-sha256", "Jefe");

    CHECK(auth->sign(raw(a), raw(b), raw(c), raw(d)) == expected);
    CHECK(auth->verify(raw(expected), raw(a), raw(b), raw(c), raw(d)));

    std::string wrong = expected;
    wrong.back() = '4';
    CHECK(!auth->verify(raw(wrong), raw(a), raw(b), raw(c), raw(d)));
    CHECK(!auth->verify(raw(expected), raw(a), raw(b), raw(c), raw("tampered")));
#if defined(__APPLE__)
    // OpenSSL's branch reads past the end of a short signature.
    CHECK(!auth->verify(raw(""), raw(a), raw(b), raw(c), raw(d)));
    CHECK(!auth->verify(raw(expected.substr(0, 10)), raw(a), raw(b), raw(c), raw(d)));
#endif
}

TEST_CASE("an unknown signature scheme is rejected") {
    CHECK_THROWS_AS(xeus::make_xauthentication("hmac-nope", "key"), std::runtime_error);
}
