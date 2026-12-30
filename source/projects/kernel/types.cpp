// Out-of-line special members for t_kernel_impl.
//
// types.h forward-declares xeus::xkernel and xeus::xcontext so that Max-facing
// code does not have to pull in the xeus headers. unique_ptr still needs the
// complete type to destroy them, so the destructor is defined here, where the
// full definitions are visible.

#include "types.h"

#include "interpreter.h"
#include "xeus/xeus_context.hpp"
#include "xeus/xkernel.hpp"
#include "nlohmann/json.hpp"

#include <cmath>

namespace mx {

t_kernel_impl::t_kernel_impl() = default;
t_kernel_impl::~t_kernel_impl() = default;

std::string format_float(double value) {
    if (!std::isfinite(value)) {
        return std::isnan(value) ? "nan" : (value > 0 ? "inf" : "-inf");
    }
    // std::to_chars for double needs macOS 13.3; the JSON writer does the same.
    std::string text = nlohmann::json(value).dump();
    if (text.size() > 2 && text.compare(text.size() - 2, 2, ".0") == 0) {
        text.resize(text.size() - 2);
    }
    return text;
}

bool t_kernel_impl::is_serving() const {
    return kernel && !shutdown_requested.load() && !thread_finished.load();
}

bool t_kernel_impl::answer_cell(int cell_id, ResultMessage result) {
    if (cell_id <= 0 || cell_id != current_execution.load()) {
        return false;
    }
    result.cell_id = cell_id;
    result_queue.push(std::move(result));
    return true;
}

} // namespace mx
